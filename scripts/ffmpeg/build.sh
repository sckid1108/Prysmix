#!/usr/bin/env bash
# Builds src/frontend/media/ffmpeg/{demux,decode}.{js,wasm} from FFmpeg and demux.c and decode.c here.
# They are committed, so nobody needs this but to change them. Linux or WSL, with git, curl, make and python3:
#   scripts/ffmpeg/build.sh [work folder]
# FFmpeg is built without its GPL and non-free parts (LGPL 2.1 or later), and without any network protocol:
# all it reads is the file the page hands it.
set -euo pipefail

FFMPEG=9.1
FFMPEG_SHA256=1a4d394ae63d190a526cd052eb4415c156b5c5e2df37efab41a7de0b8fde2433
EMSDK=7.0.5

here=$(cd "$(dirname "$0")" && pwd)
out=$(cd "$here/../../src/frontend/media" && pwd)/ffmpeg
work=${1:-/tmp/prysmix-ffmpeg}
mkdir -p "$work" "$out"
cd "$work"

if [ ! -f "ffmpeg-$FFMPEG.tar.xz" ]; then curl -fsSLO "https://ffmpeg.org/releases/ffmpeg-$FFMPEG.tar.xz"; fi
echo "$FFMPEG_SHA256  ffmpeg-$FFMPEG.tar.xz" | sha256sum -c -
if [ ! -d emsdk ]; then git clone -q --depth 1 https://github.com/emscripten-core/emsdk; fi
emsdk/emsdk install "$EMSDK" >/dev/null
emsdk/emsdk activate "$EMSDK" >/dev/null
# shellcheck disable=SC1091
source emsdk/emsdk_env.sh >/dev/null 2>&1

# What the WebView may not play, by what is in it. No HEVC, and no text, picture or stream formats.
DEMUXERS=avi,asf,mpegps,mpegts,mpegvideo,m4v,mov,matroska,ogg,flv,dv,aiff,wav,mp3,aac,flac
PARSERS=mpeg4video,mpegvideo,mpegaudio,h264,h263,vc1,mjpeg,ac3,aac,aac_latm,dca,flac,vorbis,vp3,vp8,vp9,opus,dvaudio
DECODERS=mpeg4,msmpeg4v1,msmpeg4v2,msmpeg4v3,wmv1,wmv2,wmv3,vc1,mpeg1video,mpeg2video,h261,h263,h263i,h263p,flv,h264,theora,vp3,vp6,vp6a,vp6f,vp8,vp9
DECODERS+=,mjpeg,mjpegb,dvvideo,cinepak,indeo2,indeo3,indeo4,indeo5,svq1,svq3,msvideo1,msrle,rawvideo,huffyuv,ffvhuff,ffv1,utvideo,lagarith,prores,dnxhd,cfhd,qtrle,rpza,smc,eightbps
DECODERS+=,mp1float,mp2float,mp3float,ac3,eac3,dca,aac,aac_latm,vorbis,opus,flac,alac,wmav1,wmav2,wmapro,wmalossless,wmavoice,qdm2,qdmc,mace3,mace6,amrnb,amrwb,gsm,gsm_ms,truespeech
DECODERS+=,adpcm_ms,adpcm_ima_wav,adpcm_ima_qt,adpcm_yamaha,adpcm_swf,adpcm_g726,pcm_alaw,pcm_mulaw,pcm_u8,pcm_s8,pcm_s16le,pcm_s16be,pcm_s24le,pcm_s24be,pcm_s32le,pcm_s32be,pcm_f32le,pcm_f32be,pcm_f64le,pcm_f64be,pcm_dvd,pcm_bluray

configure() { # <folder> <options...>; REUSE=1 keeps what an earlier run built, to change only demux.c or decode.c
  if [ -n "${REUSE:-}" ] && [ -f "$1/libavcodec/libavcodec.a" ]; then return; fi
  rm -rf "$1" && mkdir "$1" && tar xf "ffmpeg-$FFMPEG.tar.xz" -C "$1" --strip-components 1
  (
    cd "$1" && shift
    emconfigure ./configure --cc=emcc --cxx=em++ --ar=emar --ranlib=emranlib --nm=emnm --enable-cross-compile --target-os=none --arch=wasm32 \
      --disable-everything --disable-autodetect --disable-programs --disable-doc --disable-debug --disable-network --disable-pthreads --disable-avdevice \
      --disable-avfilter --disable-runtime-cpudetect --disable-stripping "$@"
    emmake make -j"$(nproc)"
  )
}
# Without the decoders, and small: its speed doesn't matter.
configure demux --disable-swscale --disable-swresample --enable-demuxer="$DEMUXERS" --enable-parser="$PARSERS" --extra-cflags="-Oz" --optflags=-Oz
configure decode --disable-avformat --enable-decoder="$DECODERS" --enable-parser=h264,mpegaudio --extra-cflags="-O3 -msimd128" --optflags=-O3

LINK=(-sMODULARIZE -sEXPORT_ES6 -sENVIRONMENT=worker -sALLOW_MEMORY_GROWTH -sMALLOC=emmalloc -sFILESYSTEM=0 -sEXPORTED_RUNTIME_METHODS=HEAPU8,HEAPF32,UTF8ToString,ccall -sEXPORTED_FUNCTIONS=_malloc,_free -sSTACK_SIZE=1MB)
emcc -Oz "$here/demux.c" -Idemux demux/libavformat/libavformat.a demux/libavcodec/libavcodec.a demux/libavutil/libavutil.a \
  "${LINK[@]}" -sASYNCIFY -sASYNCIFY_STACK_SIZE=65536 -sMAXIMUM_MEMORY=512MB -sINCOMING_MODULE_JS_API=locateFile,wasmBinary -o "$out/demux.js"
emcc -O3 -msimd128 "$here/decode.c" -Idecode decode/libswscale/libswscale.a decode/libswresample/libswresample.a decode/libavcodec/libavcodec.a decode/libavutil/libavutil.a \
  "${LINK[@]}" -sMAXIMUM_MEMORY=1GB -sINCOMING_MODULE_JS_API=locateFile,wasmBinary -o "$out/decode.js"
ls -l "$out"
sha256sum "$out"/*.wasm
