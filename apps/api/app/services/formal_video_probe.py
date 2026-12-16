"""Run the FFmpeg-backed PyAV decoder in a killable, bounded subprocess."""
import json
import subprocess
import sys
from pathlib import Path

def stop_decoder(process):
    if process.poll() is not None:
        return
    if sys.platform == 'win32':
        # A Windows venv redirector owns a second interpreter; kill only this owned tree.
        subprocess.run(['taskkill', '/PID', str(process.pid), '/T', '/F'], stdin=subprocess.DEVNULL,
            capture_output=True, timeout=5, creationflags=0x08000000)
    else:
        process.kill()
    process.communicate(timeout=5)


def probe(path):
    from app.errors import ApiError
    try:
        # Do not inherit a server's control pipe (Windows venv launcher can wait on it).
        process = subprocess.Popen([sys.executable, str(Path(__file__).resolve()), str(path)],
            stdin=subprocess.DEVNULL, stdout=subprocess.PIPE, stderr=subprocess.PIPE,
            creationflags=0x08000000 if sys.platform == 'win32' else 0)
        try:
            stdout, stderr = process.communicate(timeout=20)
        except subprocess.TimeoutExpired:
            stop_decoder(process)
            raise
        if process.returncode != 0:
            raise ApiError(422, 'video_invalid', 'Video decoder rejected the file (' +
                (stderr.decode('ascii', errors='ignore').strip() if stderr.strip() in
                 {b'ValueError', b'InvalidDataError', b'PermissionError', b'FileNotFoundError'} else 'decoder_error') + ')')
        data = json.loads(stdout)
        duration = data['duration_ms']
        if type(duration) is not int or not 1 <= duration <= 60000:
            raise ValueError
        return duration
    except subprocess.TimeoutExpired:
        raise ApiError(422, 'video_invalid', 'Video decoder exceeded its 20 second limit') from None
    except (OSError, ValueError, KeyError):
        raise ApiError(422, 'video_invalid', 'A decodable H.264 MP4 of at most 60 seconds is required') from None


def decode(path):
    import av
    with av.open(path, format='mov', options={'protocol_whitelist': 'file', 'enable_drefs': '0',
            'use_absolute_path': '0'}) as container:
        if container.metadata.get('major_brand', '').strip() not in {'isom', 'iso2', 'mp41', 'mp42', 'avc1'}:
            raise ValueError
        if len(container.streams.video) != 1 or len(container.streams) > 2:
            raise ValueError
        stream = container.streams.video[0]
        codec = stream.codec_context
        if codec.name != 'h264' or codec.width < 1 or codec.height < 1 or codec.width * codec.height > 2073600:
            raise ValueError
        if any(s.type != 'video' and (s.type != 'audio' or s.codec_context.name != 'aac') for s in container.streams):
            raise ValueError
        if container.duration is not None and container.duration / av.time_base > 60:
            raise ValueError
        for track in container.streams:
            track.codec_context.thread_count = 1
        video_count, audio_count, audio_samples = 0, 0, 0
        end, video_end = 0, 0
        # Decode every permitted track: AAC can outlast or start after the video.
        for frame in container.decode():
            if frame.pts is None or frame.time_base is None:
                raise ValueError
            start = float(frame.pts * frame.time_base)
            if start < -1:
                raise ValueError
            if isinstance(frame, av.VideoFrame):
                video_count += 1
                if video_count > 3600 or frame.width * frame.height > 2073600:
                    raise ValueError
                duration = float(frame.duration * frame.time_base)
                video_end = max(video_end, start + duration)
            elif isinstance(frame, av.AudioFrame):
                audio_count += 1
                if not 8000 <= frame.sample_rate <= 96000 or len(frame.layout.channels) > 2:
                    raise ValueError
                audio_samples += frame.samples
                if audio_count > 6000 or audio_samples > frame.sample_rate * 61:
                    raise ValueError
                duration = frame.samples / frame.sample_rate
            else:
                raise ValueError
            end = max(end, start + duration)
            if end > 60:
                raise ValueError
        if video_count < 1 or video_end <= 0 or end <= 0:
            raise ValueError
        return {'duration_ms': round(end * 1000)}


if __name__ == '__main__':
    try:
        print(json.dumps(decode(sys.argv[1])))
    except Exception as error:
        print(type(error).__name__, file=sys.stderr)
        sys.exit(1)
