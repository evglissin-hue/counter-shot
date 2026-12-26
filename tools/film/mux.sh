#!/bin/bash
# mux.sh OUT.mp4: the sound laid under the picture (the picture is only copied).
cd "$(dirname "$0")/.film"
ffmpeg -y -loglevel error -i cut/picture.mp4 -i snd/mix.wav -map 0:v -map 1:a -c:v copy -c:a aac -b:a 224k -movflags +faststart -metadata title="Keepfall" cut/whole.part.mp4 && mv cut/whole.part.mp4 "$1"
ffprobe -v error -show_entries format=duration,size,bit_rate:stream=codec_name,width,height,nb_frames,duration -of default=nw=1 "$1"
