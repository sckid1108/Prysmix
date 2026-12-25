// Prysmix's side of FFmpeg's libavformat: opens a file and gives its video and sound packets one at a time.
// Compiled to WebAssembly on its own (build.sh), apart from the decoders, because its reads wait for the
// page: Emscripten's Asyncify makes that possible, at a cost in speed that only matters for decoding.
#include <emscripten.h>
#include <libavformat/avformat.h>
#include <libavutil/display.h>
#include <stdio.h>

#define KEEP EMSCRIPTEN_KEEPALIVE
#define IO_BUFFER (256 * 1024)
#define MAX_BROKEN 100 // damaged places to look past in a row
#define MICRO ((AVRational){1, 1000000})

// The page's own read: up to `length` bytes of the file from `position`, 0 at its end, negative if it failed.
EM_ASYNC_JS(int, page_read, (double position, uint8_t *to, int length), {
  const bytes = await Module.read(position, length);
  if (!bytes) return -1;
  HEAPU8.set(bytes, to);
  return bytes.length;
});

static AVFormatContext *input;
static AVPacket *packet;
static double file_size, file_position;
static int streams[2] = {-1, -1}; // the picture's and the sound's
static char text[2048];

static int read_packet(void *unused, uint8_t *to, int length) {
  int got = page_read(file_position, to, length);
  if (got < 0) return AVERROR(EIO);
  if (got == 0) return AVERROR_EOF;
  file_position += got;
  return got;
}

static int64_t seek_to(void *unused, int64_t offset, int whence) {
  if (whence & AVSEEK_SIZE) return (int64_t)file_size;
  whence &= ~AVSEEK_FORCE;
  double to = offset + (whence == SEEK_CUR ? file_position : whence == SEEK_END ? file_size : 0);
  if (to < 0 || to > file_size) return AVERROR(EINVAL);
  file_position = to;
  return (int64_t)to;
}

// Opens the file, `size` bytes long. 0, or FFmpeg's error. `name` helps to tell formats that look alike.
KEEP int demux_open(double size, const char *name) {
  av_log_set_level(AV_LOG_QUIET);
  file_size = size;
  uint8_t *buffer = av_malloc(IO_BUFFER);
  input = avformat_alloc_context();
  packet = av_packet_alloc();
  if (!buffer || !input || !packet) return AVERROR(ENOMEM);
  input->pb = avio_alloc_context(buffer, IO_BUFFER, 0, NULL, read_packet, NULL, seek_to);
  if (!input->pb) return AVERROR(ENOMEM);
  // Nothing a file names is ever opened: no playlists, no other files, no network.
  input->flags |= AVFMT_FLAG_CUSTOM_IO | AVFMT_FLAG_GENPTS;
  input->probesize = 8 * 1024 * 1024;
  input->max_analyze_duration = 5 * AV_TIME_BASE;
  int err = avformat_open_input(&input, name, NULL, NULL);
  if (err < 0) return err;
  err = avformat_find_stream_info(input, NULL);
  if (err < 0) return err;
  streams[0] = av_find_best_stream(input, AVMEDIA_TYPE_VIDEO, -1, -1, NULL, 0);
  // A cover in an audio file is a picture, not a film.
  if (streams[0] >= 0 && (input->streams[streams[0]]->disposition & AV_DISPOSITION_ATTACHED_PIC)) streams[0] = -1;
  streams[1] = av_find_best_stream(input, AVMEDIA_TYPE_AUDIO, -1, streams[0], NULL, 0);
  for (unsigned i = 0; i < input->nb_streams; i++)
    if ((int)i != streams[0] && (int)i != streams[1]) input->streams[i]->discard = AVDISCARD_ALL;
  return 0;
}

// The file's length in seconds, or 0 if it doesn't say.
KEEP double demux_duration(void) { return input->duration == AV_NOPTS_VALUE ? 0 : input->duration / (double)AV_TIME_BASE; }
// What its timestamps start from, in seconds.
KEEP double demux_start(void) { return input->start_time == AV_NOPTS_VALUE ? 0 : input->start_time / (double)AV_TIME_BASE; }

// One stream (0 the picture's, 1 the sound's) as JSON, for decode_open. Empty if the file has none.
KEEP const char *demux_stream(int kind) {
  text[0] = 0;
  if (streams[kind] < 0) return text;
  AVStream *s = input->streams[streams[kind]];
  AVCodecParameters *p = s->codecpar;
  AVRational aspect = av_guess_sample_aspect_ratio(input, s, NULL);
  AVRational rate = av_guess_frame_rate(input, s, NULL);
  const AVPacketSideData *turned = av_packet_side_data_get(p->coded_side_data, p->nb_coded_side_data, AV_PKT_DATA_DISPLAYMATRIX);
  double turn = turned ? av_display_rotation_get((int32_t *)turned->data) : 0;
  snprintf(text, sizeof text,
           "{\"codec\":%d,\"name\":\"%s\",\"tag\":%u,\"format\":%d,\"profile\":%d,\"level\":%d,\"bitRate\":%lld,\"blockAlign\":%d,"
           "\"codedBits\":%d,\"rawBits\":%d,\"width\":%d,\"height\":%d,\"aspect\":%.9g,\"frameRate\":%.9g,\"turn\":%.9g,"
           "\"sampleRate\":%d,\"channels\":%d}",
           p->codec_id, avcodec_get_name(p->codec_id), p->codec_tag, p->format, p->profile, p->level, (long long)p->bit_rate, p->block_align,
           p->bits_per_coded_sample, p->bits_per_raw_sample, p->width, p->height,
           aspect.num > 0 && aspect.den > 0 ? av_q2d(aspect) : 1, rate.num > 0 && rate.den > 0 ? av_q2d(rate) : 0, turn == turn ? turn : 0,
           p->sample_rate, p->ch_layout.nb_channels);
  return text;
}
KEEP uint8_t *demux_extradata(int kind) { return input->streams[streams[kind]]->codecpar->extradata; }
KEEP int demux_extradata_size(int kind) { return input->streams[streams[kind]]->codecpar->extradata_size; }

// Reads the next packet of either stream: 0 the picture's, 1 the sound's, negative at the end or an error.
KEEP int demux_next(void) {
  for (int broken = 0;;) {
    av_packet_unref(packet);
    int err = av_read_frame(input, packet);
    // There may be more past a damaged place.
    if (err == AVERROR_INVALIDDATA && ++broken < MAX_BROKEN) continue;
    if (err < 0) return err;
    for (int kind = 0; kind < 2; kind++)
      if (packet->stream_index == streams[kind]) {
        av_packet_rescale_ts(packet, input->streams[streams[kind]]->time_base, MICRO);
        return kind;
      }
  }
}
KEEP uint8_t *packet_data(void) { return packet->data; }
KEEP int packet_size(void) { return packet->size; }
KEEP int packet_flags(void) { return packet->flags; }
// Its times in microseconds, NaN where the file gives none.
static double micro(int64_t t) { return t == AV_NOPTS_VALUE ? NAN : (double)t; }
KEEP double packet_pts(void) { return micro(packet->pts); }
KEEP double packet_dts(void) { return micro(packet->dts); }
KEEP double packet_duration(void) { return (double)packet->duration; }

// Moves to the last place at or before `micros` that the picture (or else the sound) can start from.
KEEP int demux_seek(double micros) {
  int kind = streams[0] >= 0 ? 0 : 1;
  int64_t to = av_rescale_q((int64_t)micros, MICRO, input->streams[streams[kind]]->time_base);
  int err = avformat_seek_file(input, streams[kind], INT64_MIN, to, to, 0);
  // Some files can't be looked up a time in: from their start, all before it is decoded and left out.
  return err < 0 ? av_seek_frame(input, -1, 0, AVSEEK_FLAG_BYTE) : err;
}
