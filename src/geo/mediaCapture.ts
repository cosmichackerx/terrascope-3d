export function captureCanvasPng(
  canvas: HTMLCanvasElement | null,
  filename = `terrascope-photo-${Date.now()}.png`,
): boolean {
  if (!canvas) return false;
  try {
    const url = canvas.toDataURL('image/png');
    const a = document.createElement('a');
    a.href = url;
    a.download = filename;
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    return true;
  } catch {
    return false;
  }
}

export class CanvasClipRecorder {
  private recorder: MediaRecorder | null = null;
  private chunks: BlobPart[] = [];

  get isRecording(): boolean {
    return this.recorder?.state === 'recording';
  }

  start(canvas: HTMLCanvasElement | null, onStopComplete?: (ok: boolean) => void): boolean {
    if (!canvas || typeof MediaRecorder === 'undefined' || typeof canvas.captureStream !== 'function') {
      return false;
    }
    try {
      const stream = canvas.captureStream(30);
      const mimeType = MediaRecorder.isTypeSupported('video/webm;codecs=vp9')
        ? 'video/webm;codecs=vp9'
        : 'video/webm';
      this.chunks = [];
      const rec = new MediaRecorder(stream, { mimeType });
      rec.ondataavailable = (ev) => {
        if (ev.data && ev.data.size > 0) this.chunks.push(ev.data);
      };
      rec.onstop = () => {
        try {
          if (this.chunks.length > 0) {
            const blob = new Blob(this.chunks, { type: 'video/webm' });
            const url = URL.createObjectURL(blob);
            const a = document.createElement('a');
            a.href = url;
            a.download = `terrascope-clip-${Date.now()}.webm`;
            document.body.appendChild(a);
            a.click();
            document.body.removeChild(a);
            window.setTimeout(() => URL.revokeObjectURL(url), 1500);
            onStopComplete?.(true);
          } else {
            onStopComplete?.(false);
          }
        } catch {
          onStopComplete?.(false);
        }
        this.chunks = [];
      };
      rec.start(250);
      this.recorder = rec;
      return true;
    } catch {
      return false;
    }
  }

  stop(): void {
    if (this.recorder && this.recorder.state === 'recording') {
      this.recorder.stop();
    }
  }
}
