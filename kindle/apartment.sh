#!/bin/sh
# Name: Apartment
# Author: travis
# DontUseFBInk
#
# Plays the stick figure's apartment full screen on a jailbroken Kindle.
# Tap the screen (or press the power button) to go back to the normal Kindle.
# Goes in /mnt/us/documents. Needs /mnt/us/apartment/ca.pem and the jailbreak's /mnt/us/libkh/bin/fbink.

URL=${APARTMENT_URL:-https://traviissus-hub.github.io/apartment}
US=${APARTMENT_US:-/mnt/us}
RUN=${APARTMENT_RUN:-/var/tmp/apartment}
INPUT=${APARTMENT_INPUT:-/dev/input}
CHECK=30000   # look for new frames every 300 s (in hundredths of a second)
CLEAN=30000   # full flash every 300 s, to clear ghosting
LOG=$US/apartment/log.txt

log() { echo "$(date '+%m-%d %H:%M:%S') $*" >>"$LOG"; } 2>/dev/null

# Run from a copy in memory, in our own session, so that closing the Kindle's screen program doesn't stop us.
if [ "$1" != run ]; then
    mkdir -p "$RUN" "$US/apartment"
    if [ -f "$RUN/pid" ] && kill -0 "$(cat "$RUN/pid")" 2>/dev/null; then exit 0; fi
    cp -f "$0" "$RUN/play.sh"
    if command -v setsid >/dev/null 2>&1; then S=setsid; else S=; fi
    $S sh "$RUN/play.sh" run </dev/null >/dev/null 2>&1 &
    exit 0
fi

echo $$ >"$RUN/pid"
trap '' TERM HUP
cd "$RUN" || exit 1
rm -rf cur ready next in.* new.txt frames.tar.gz
cp -f "$US/libkh/bin/fbink" "$US/apartment/ca.pem" . && chmod 755 fbink
: >"$LOG"
log "starting"

now() { read -r up _ </proc/uptime; T=${up%.*}${up#*.}; }
get() { curl -fsS -m 90 --cacert ca.pem -o "$1" "$URL/$1?t=$(date +%s)" 2>>"$LOG"; }

ids() { grep -E "^(id|tz) " "$1" 2>/dev/null; }
same() { [ "$(ids "$1")" = "$(ids cur/frames.txt)" ]; }

# Download a new set of frames, if there is one, into ready/
fetch() {
    get frames.txt || { log "could not check for new frames"; return 1; }
    same frames.txt && return 0
    get frames.tar.gz || { log "could not download the frames"; return 1; }
    rm -rf next && mkdir next && gunzip -c frames.tar.gz | tar -xf - -C next || { log "bad download"; return 1; }
    [ -f next/loop/0.png ] && [ -f next/frames.txt ] || { log "download is missing frames"; return 1; }
    same next/frames.txt && return 0
    rm -rf ready && mv next ready && log "new frames"
}

say() { ./fbink -q -m -y -3 "$1" >/dev/null 2>&1; }

quit() {
    kill -9 $readers $fetcher 2>/dev/null
    lipc-set-prop com.lab126.powerd preventScreenSaver 0 2>/dev/null
    log "$1"
    [ -n "$stopped" ] && { ./fbink -q -c; say "Going back to the Kindle..."; start lab126_gui; }
    cd / && rm -rf "$RUN"
    exit 0
}

# Put picture $1 on the screen, with the given refresh options. Kitchen pictures get the clock drawn over them first,
# so it shows the time now and not the time when the pictures were made.
show() {
    p=$1; shift
    n=
    if [ -f "${p%.png}.night" ]; then n=n; fi
    if [ -n "$n" ] || [ -f "${p%.png}.kitchen" ]; then
        face=cur/clock/$(((($(date +%s) + tz * 60) / 300) % 144))$n.png
        if [ -f "$face" ]; then
            ./fbink -q -b -g file=$p
            ./fbink -q -b -g file=$face,x=$cx,y=$cy
            ./fbink -q "$@" -s top=0,left=0,width=758,height=1024
            return
        fi
    fi
    ./fbink -q "$@" -g file=$p
}

# Get the first frames while the normal Kindle is still up, so a Wi-Fi problem changes nothing.
say "  Getting the apartment...  "
tries=0
until fetch && [ -d ready ]; do
    tries=$((tries + 1))
    if [ $tries -ge 4 ]; then
        say "  No connection. Turn on Wi-Fi and try again.  "
        quit "gave up: no connection"
    fi
    sleep 5
done

stop lab126_gui
stopped=1
sleep 2
lipc-set-prop com.lab126.powerd preventScreenSaver 1 2>/dev/null
sleep 1

# Any touch or button press leaves one event in a file, which ends the show.
n=0
for e in "$INPUT"/event*; do
    dd if="$e" of=in.$n bs=16 count=1 2>/dev/null &
    readers="$readers $!"
    n=$((n + 1))
done

flash=1
now; checked=$T; cleaned=$T; due=$T
while :; do
    if [ -d ready ]; then
        rm -rf cur && mv ready cur
        intro=0; loop=0; ms=500; tz=0; cx=0; cy=0
        while read -r k v; do
            case $k in intro) intro=$v ;; loop) loop=$v ;; ms) ms=$v ;; tz) tz=$v ;; clock) cx=${v% *}; cy=${v#* } ;; esac
        done <cur/frames.txt
        i=0
    fi
    if [ "$i" -lt "$intro" ]; then f=cur/intro/$i.png; else f=cur/loop/$((i - intro)).png; fi
    # The scene can jump between the walk and the loop, so flash there too.
    if [ -n "$flash" ] || { [ "$i" -eq "$intro" ] && [ -z "$looped" ]; }; then
        show $f -f -W GC16; flash=
    else
        show $f -W DU
    fi
    looped=
    i=$((i + 1))
    if [ "$i" -ge $((intro + loop)) ]; then i=$intro; looped=1; fi

    for e in in.*; do [ -s "$e" ] && quit "stopped by touch or button"; done
    now
    if [ $((T - cleaned)) -ge $CLEAN ]; then flash=1; cleaned=$T; fi
    if [ $((T - checked)) -ge $CHECK ]; then checked=$T; fetch & fetcher=$!; fi

    # Keep an even beat, and don't rush to catch up after a slow frame.
    due=$((due + ms / 10))
    if [ $due -gt "$T" ]; then usleep $(((due - T) * 10000)) || sleep 1; else due=$T; fi
done
