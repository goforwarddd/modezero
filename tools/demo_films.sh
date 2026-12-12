#!/bin/bash
# Makes the films of Avi dancing ready for the Teaching page: 720 wide, H.264 with sound, the
# start of the file readable first, and a still from each for the picture it shows before it plays.
#   tools/demo_films.sh "<folder with the six films>"
# Writes public/video/avi-demo-<n>.mp4 and media-src/avi-demos/demo-<n>.jpg; run npm run media after.
# The order here is the order on the page (src/data/teaching.ts, `demos`).
set -e
from="$1"
root="$(cd "$(dirname "$0")/.." && pwd)"
mkdir -p "$root/public/video" "$root/media-src/avi-demos"
i=0
for f in "24E215DE-0A1D-4A7A-924A-F001D62303FA_afe28b65fa38ed1be4fdcfdae83ad4af.mov" "copy_00A9F86A-9331-4ED8-8BA7-440309A3DEB8.mov" "copy_CA089203-0EB4-43D9-85F1-933D1C2C9DE2.MOV" "F0742B43-738F-4813-BD5A-67E1FF763ACF.mov" "AviEmma01.mov" "copy_F9853D88-C856-450F-A311-426E7C10D33F.MOV"; do
  i=$((i+1))
  ffmpeg -v error -y -i "$from/$f" -vf "scale=720:1280:flags=lanczos,fps=30" -c:v libx264 -preset fast -crf 27 -maxrate 1400k -bufsize 2800k -pix_fmt yuv420p -profile:v high -c:a aac -b:a 96k -ac 2 -movflags +faststart -map_metadata -1 "$root/public/video/avi-demo-$i.mp4"
  ffmpeg -v error -y -ss 1.5 -i "$from/$f" -frames:v 1 -vf "scale=1080:1920" -q:v 2 "$root/media-src/avi-demos/demo-$i.jpg"
done
