# Timeline Annotator

A single Node.js script that takes a video file, extracts frames with ffmpeg, and spits out a self-contained HTML file where you can stick notes on a visual timeline. No server, no dependencies beyond ffmpeg and Node. Open the HTML in any browser and start annotating.

I built this because I kept wanting to leave timestamped feedback on screen recordings without firing up a full video editor or paying for some SaaS review tool.

## What it does

- Extracts frames at a configurable interval (default: every 5 seconds)
- Generates a single HTML file with all frames embedded as base64 (works offline, share it with anyone)
- Color-coded sticky notes you can place, drag, and edit directly on the timeline
- Works with both landscape and portrait video
- Export notes as timestamped plain text

## Requirements

- Node.js
- ffmpeg (`brew install ffmpeg`)

## Usage

```
node timeline.mjs recording.mov
```

That gives you a `timeline.html` you can open in any browser.

### Options

| Flag | What it does | Default |
|------|-------------|---------|
| `--interval <seconds>` | Time between frame captures | 5 |
| `--width <pixels>` | Thumbnail size (longest dimension) | 360 |
| `--output <file>` | Output HTML path | timeline.html |
| `--open` | Open in browser after generating | off |

### Examples

```
# Every 2 seconds, open when done
node timeline.mjs demo.mov --interval 2 --open

# Bigger thumbnails, custom output name
node timeline.mjs screen.mov --width 480 --output review.html
```

## Annotating

1. Click **+ Add Note** to enter annotation mode
2. Pick a color
3. Click anywhere on the timeline to place a note
4. Type your note, hit Enter to save
5. Double-click a note to edit, drag to reposition
6. **Export Notes** dumps everything as `[timestamp] note text`

Esc cancels whatever you're doing. Notes are in-memory only (refresh = gone), so export before you close.
