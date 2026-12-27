#!/bin/bash
# the sergeant: a little lower and bigger, warm, close, in a small stone room
cd "$(dirname "$0")/.film/vo" && mkdir -p fx
for f in ${1:-0?.wav 1?.wav}; do
  ffmpeg -y -loglevel error -i $f -af "aresample=48000,rubberband=pitch=0.9:formant=shifted:pitchq=quality,highpass=f=70,equalizer=f=150:t=q:w=0.9:g=3,equalizer=f=420:t=q:w=1.2:g=-2,equalizer=f=3200:t=q:w=1.1:g=2.5,acompressor=threshold=-22dB:ratio=3:attack=8:release=160:makeup=5dB,aecho=0.9:0.6:23|37|53:0.10|0.07|0.05,alimiter=limit=0.9" -ac 1 fx/$f
done
for f in fx/*.wav; do echo "$f $(ffprobe -v error -show_entries format=duration -of csv=p=0 $f) $(ffmpeg -hide_banner -i $f -af volumedetect -f null - 2>&1 | grep -o 'm[axe]*[an]*_volume.*' | tr '\n' ' ')"; done
