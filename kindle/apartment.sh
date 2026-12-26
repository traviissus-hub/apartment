#!/bin/sh
# Name: Apartment
# Author: travis
# DontUseFBInk
#
# Plays the stick figure's apartment full screen on a jailbroken Kindle, in real time. It downloads his next 12 hours
# as scenes and starts each one when the Kindle's clock says so, so it stays right even when Wi-Fi or GitHub is slow.
# Tap the screen (or press the power button) to go back to the normal Kindle.
# Goes in /mnt/us/documents. Needs /mnt/us/apartment/ca.pem and the jailbreak's /mnt/us/libkh/bin/fbink.

URL=${APARTMENT_URL:-https://traviissus-hub.github.io/apartment}
US=${APARTMENT_US:-/mnt/us}
RUN=${APARTMENT_RUN:-/var/tmp/apartment}
INPUT=${APARTMENT_INPUT:-/dev/input}
CHECK=60000   # look for new scenes every 600 s (in hundredths of a second)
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
rm -rf cur ready next in.* new.txt frames.tar.gz scenes plan.txt
mkdir scenes
cp -f "$US/libkh/bin/fbink" "$US/apartment/ca.pem" . && chmod 755 fbink
: >"$LOG"
log "starting"

now() { read -r up _ </proc/uptime; T=${up%.*}${up#*.}; }
get() { curl -fsS -m 90 --cacert ca.pem -o "$2" "$URL/$1?t=$(date +%s)" 2>>"$LOG"; }

# Download one scene (or the clock faces), if we don't have it yet
load() {
    [ -d "scenes/$1" ] && return 0
    rm -rf scenes/new && mkdir scenes/new
    if get "scenes/$1.tar.gz" scenes/new.gz && gunzip -c scenes/new.gz | tar -xf - -C scenes/new && [ -f "scenes/new/$2" ]; then
        mv scenes/new "scenes/$1"; rm -f scenes/new.gz
    else
        log "could not download scene $1"; return 1
    fi
}

# Get the plan and every scene in it, the one for now first, and throw away the old ones
fetch() {
    get plan.txt plan.new || { log "could not check for new scenes"; return 1; }
    grep -q '^at ' plan.new || { log "bad plan"; return 1; }
    ok=0
    while read -r k v id _; do
        case $k in faces) load "$v" 0.png ;; at) load "$id" loop/0.png || ok=1 ;; esac
        # as soon as the first scene is here there is something to show
        [ "$k" = at ] && [ ! -f plan.txt ] && [ -d "scenes/$id" ] && cp plan.new plan.txt
    done <plan.new
    mv plan.new plan.txt
    for d in scenes/*; do
        id=${d#scenes/}
        grep -q " $id" plan.txt || [ "$id" = "$(cat cur 2>/dev/null)" ] || rm -rf "$d"
    done
    return $ok
}

# Find the scene for right now: the last one that has started and is downloaded
pick() {
    t=$(date +%s); want=; since=0
    while read -r k v id _; do
        case $k in
            ms) ms=$v ;; clean) clean=$((v * 100)) ;; tz) tz=$v ;; clock) cx=$v; cy=$id ;; faces) faces=$v ;;
            at) if [ "$v" -le "$t" ] && [ -d "scenes/$id" ]; then want=$id; since=$v; fi ;;
        esac
    done <plan.txt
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
        face=scenes/$faces/$(((($(date +%s) + tz * 60) / 300) % 144))$n.png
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
until fetch || [ -f plan.txt ]; do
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
cur=; beats=0; ms=500; clean=6000; tz=0; cx=0; cy=0; faces=
now; checked=$T; cleaned=$T; due=$T
while :; do
    # Every few seconds, see if it's time for the next scene.
    if [ $((beats % 8)) -eq 0 ]; then
        pick
        if [ -n "$want" ] && [ "$want" != "$cur" ]; then
            intro=0; loop=1
            while read -r k v; do
                case $k in intro) intro=$v ;; loop) loop=$v ;; esac
            done <"scenes/$want/frames.txt"
            # Show him walking over, unless he started a while ago.
            i=0; [ $((t - since)) -gt 300 ] && i=$intro
            cur=$want; echo "$cur" >cur
            log "scene $cur"
        fi
    fi
    beats=$((beats + 1))
    if [ "$i" -lt "$intro" ]; then f=scenes/$cur/intro/$i.png; else f=scenes/$cur/loop/$((i - intro)).png; fi
    if [ -n "$flash" ]; then
        show $f -f -W GC16; flash=
    else
        show $f -W DU
    fi
    i=$((i + 1))
    if [ "$i" -ge $((intro + loop)) ]; then i=$intro; fi

    for e in in.*; do [ -s "$e" ] && quit "stopped by touch or button"; done
    now
    if [ $((T - cleaned)) -ge $clean ]; then flash=1; cleaned=$T; fi
    if [ $((T - checked)) -ge $CHECK ]; then checked=$T; fetch & fetcher=$!; fi

    # Keep an even beat, and don't rush to catch up after a slow frame.
    due=$((due + ms / 10))
    if [ $due -gt "$T" ]; then usleep $(((due - T) * 10000)) || sleep 1; else due=$T; fi
done
