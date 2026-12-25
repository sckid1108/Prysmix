// Prysmix's side of FFmpeg's decoders: takes the packets demux.c gives, and gives pictures as 4:2:0 and sound
// as 48 kHz stereo, which is what the WebView's encoders take. Compiled to WebAssembly on its own (build.sh).
#include <emscripten.h>
#include <libavcodec/avcodec.h>
#include <libavutil/imgutils.h>
#include <libavutil/opt.h>
#include <libswresample/swresample.h>
#include <libswscale/swscale.h>
#include <math.h>

#define KEEP EMSCRIPTEN_KEEPALIVE
#define MICRO ((AVRational){1, 1000000})
#define SAMPLE_RATE 48000
#define MAX_SIDE 8192

static AVCodecContext *codecs[2]; // the picture's and the sound's
static AVFrame *frame;
static AVPacket *packet;
static struct SwsContext *scaler;
static SwrContext *resampler;
static uint8_t *picture;
static size_t picture_room;
static int width, height, matrix;
static double aspect;
static float *sound;
static int sound_room;

// Opens a stream's decoder from what demux_stream said of it. 0, or FFmpeg's error.
KEEP int decode_open(int kind, int codec_id, unsigned tag, int format, int profile, int level, double bit_rate, int block_align, int coded_bits,
                     int raw_bits, int w, int h, int sample_rate, int channels, const uint8_t *extradata, int extradata_size) {
  av_log_set_level(AV_LOG_QUIET);
  if (!frame) frame = av_frame_alloc();
  if (!packet) packet = av_packet_alloc();
  const AVCodec *codec = avcodec_find_decoder(codec_id);
  if (!codec) return AVERROR_DECODER_NOT_FOUND;
  AVCodecContext *c = codecs[kind] = avcodec_alloc_context3(codec);
  if (!frame || !packet || !c) return AVERROR(ENOMEM);
  c->codec_tag = tag;
  c->profile = profile;
  c->level = level;
  c->bit_rate = (int64_t)bit_rate;
  c->bits_per_coded_sample = coded_bits;
  c->bits_per_raw_sample = raw_bits;
  c->pkt_timebase = MICRO;
  c->max_pixels = (int64_t)MAX_SIDE * MAX_SIDE;
  if (kind == 0) {
    c->pix_fmt = format;
    c->width = c->coded_width = w;
    c->height = c->coded_height = h;
  } else {
    c->sample_fmt = format;
    c->sample_rate = sample_rate;
    c->block_align = block_align;
    av_channel_layout_default(&c->ch_layout, channels);
  }
  if (extradata_size > 0) {
    c->extradata = av_mallocz(extradata_size + AV_INPUT_BUFFER_PADDING_SIZE);
    if (!c->extradata) return AVERROR(ENOMEM);
    memcpy(c->extradata, extradata, extradata_size);
    c->extradata_size = extradata_size;
  }
  return avcodec_open2(c, codec, NULL);
}

// Room for the next packet's bytes, for the page to put them in, or 0.
KEEP uint8_t *decode_room(int size) {
  av_packet_unref(packet);
  return av_new_packet(packet, size) < 0 ? NULL : packet->data;
}
// Decodes the packet put in the room (its times in microseconds, NaN for none), or with `kind` alone ends the stream.
KEEP int decode_send(int kind, double pts, double dts, double duration, int flags, int end) {
  if (end) return avcodec_send_packet(codecs[kind], NULL);
  packet->pts = isnan(pts) ? AV_NOPTS_VALUE : (int64_t)pts;
  packet->dts = isnan(dts) ? AV_NOPTS_VALUE : (int64_t)dts;
  packet->duration = (int64_t)duration;
  packet->flags = flags;
  packet->time_base = MICRO;
  return avcodec_send_packet(codecs[kind], packet);
}
// The next picture or run of samples: 1 if there is one, 0 if it wants more packets or the stream has ended, else an error.
KEEP int decode_next(int kind) {
  av_frame_unref(frame);
  int err = avcodec_receive_frame(codecs[kind], frame);
  return err >= 0 ? 1 : err == AVERROR(EAGAIN) || err == AVERROR_EOF ? 0 : err;
}
// When it is, and how long it lasts, in microseconds: NaN and 0 where that isn't known.
KEEP double frame_time(void) { return frame->best_effort_timestamp == AV_NOPTS_VALUE ? NAN : (double)frame->best_effort_timestamp; }
KEEP double frame_duration(void) { return (double)frame->duration; }

// Smooths an interlaced picture's plane: its two fields are from different moments, and comb where things move.
static void blend_fields(uint8_t *plane, int w, int h) {
  if (h < 3) return;
  uint8_t *above = av_memdup(plane, w), *row = av_malloc(w);
  if (above && row)
    for (int y = 1; y < h - 1; y++) {
      uint8_t *at = plane + (size_t)y * w, *below = at + w;
      memcpy(row, at, w);
      for (int x = 0; x < w; x++) at[x] = (above[x] + 2 * at[x] + below[x] + 2) >> 2;
      memcpy(above, row, w);
    }
  av_free(above);
  av_free(row);
}

// The picture as 8-bit 4:2:0, its three planes one after another, with an even width and height; 0 if it can't be.
KEEP uint8_t *frame_picture(void) {
  int w = frame->width & ~1, h = frame->height & ~1;
  if (w < 2 || h < 2 || w > MAX_SIDE || h > MAX_SIDE) return NULL;
  size_t size = (size_t)w * h * 3 / 2;
  if (size > picture_room) {
    av_free(picture);
    picture = av_malloc(size);
    picture_room = picture ? size : 0;
    if (!picture) return NULL;
  }
  uint8_t *planes[4] = {picture, picture + (size_t)w * h, picture + (size_t)w * h * 5 / 4, NULL};
  int strides[4] = {w, w / 2, w / 2, 0};
  // 1 is BT.709, 6 is BT.601: a file that doesn't say is taken as players do, by its size.
  matrix = frame->colorspace == AVCOL_SPC_BT709 ? 1 : frame->colorspace == AVCOL_SPC_SMPTE170M || frame->colorspace == AVCOL_SPC_BT470BG ? 6 : h >= 720 ? 1 : 6;
  if (frame->format == AV_PIX_FMT_YUV420P && frame->color_range != AVCOL_RANGE_JPEG) {
    av_image_copy(planes, strides, (const uint8_t **)frame->data, frame->linesize, AV_PIX_FMT_YUV420P, w, h);
  } else {
    scaler = sws_getCachedContext(scaler, w, h, frame->format, w, h, AV_PIX_FMT_YUV420P, SWS_BILINEAR | SWS_ACCURATE_RND, NULL, NULL, NULL);
    if (!scaler) return NULL;
    const int *table = sws_getCoefficients(matrix == 1 ? SWS_CS_ITU709 : SWS_CS_ITU601);
    sws_setColorspaceDetails(scaler, table, frame->color_range == AVCOL_RANGE_JPEG, table, 0, 0, 1 << 16, 1 << 16);
    if (sws_scale(scaler, (const uint8_t *const *)frame->data, frame->linesize, 0, h, planes, strides) < 0) return NULL;
  }
  if (frame->flags & AV_FRAME_FLAG_INTERLACED) {
    blend_fields(planes[0], w, h);
    blend_fields(planes[1], w / 2, h / 2);
    blend_fields(planes[2], w / 2, h / 2);
  }
  width = w;
  height = h;
  aspect = frame->sample_aspect_ratio.num > 0 && frame->sample_aspect_ratio.den > 0 ? av_q2d(frame->sample_aspect_ratio) : 0;
  return picture;
}
KEEP int picture_width(void) { return width; }
KEEP int picture_height(void) { return height; }
KEEP int picture_matrix(void) { return matrix; }
// How wide a pixel is for its height, or 0 if the picture doesn't say.
KEEP double picture_aspect(void) { return aspect; }

// The samples as interleaved 48 kHz stereo floats: how many of each channel, or an error. sound_data has them.
KEEP int frame_sound(void) {
  static const AVChannelLayout stereo = AV_CHANNEL_LAYOUT_STEREO;
  static int rate, format;
  static AVChannelLayout layout;
  if (!resampler || rate != frame->sample_rate || format != frame->format || av_channel_layout_compare(&layout, &frame->ch_layout)) {
    swr_free(&resampler);
    int err = swr_alloc_set_opts2(&resampler, &stereo, AV_SAMPLE_FMT_FLT, SAMPLE_RATE, &frame->ch_layout, frame->format, frame->sample_rate, 0, NULL);
    if (err < 0 || (err = swr_init(resampler)) < 0) return err;
    rate = frame->sample_rate;
    format = frame->format;
    av_channel_layout_copy(&layout, &frame->ch_layout);
  }
  int room = swr_get_out_samples(resampler, frame->nb_samples);
  if (room > sound_room) {
    av_free(sound);
    sound = av_malloc_array(room, 2 * sizeof(float));
    sound_room = sound ? room : 0;
    if (!sound) return AVERROR(ENOMEM);
  }
  return swr_convert(resampler, (uint8_t **)&sound, sound_room, (const uint8_t **)frame->extended_data, frame->nb_samples);
}
KEEP float *sound_data(void) { return sound; }

// Forgets what was being decoded, before going on from another place in the file.
KEEP void decode_flush(void) {
  for (int kind = 0; kind < 2; kind++)
    if (codecs[kind]) avcodec_flush_buffers(codecs[kind]);
  swr_free(&resampler);
}
