# enc.sh game start dur [crop w:h:x:y]
g=$1; ss=$2; d=${3:-6}; c=${4:+crop=$4,}
mkdir -p /tmp/jjrec/out
ffmpeg -loglevel error -y -ss $ss -t $d -i $(ls /tmp/jjrec/v_$g/*.webm) -an -vf "${c}fps=30,scale=480:300:flags=lanczos,format=yuv420p" -c:v libx264 -preset veryfast -crf 26 -profile:v main -movflags +faststart /tmp/jjrec/out/$g.mp4
ls -la /tmp/jjrec/out/$g.mp4
