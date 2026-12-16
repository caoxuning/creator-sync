"""Real MP4 timeline checks, independent of PostgreSQL and API fixtures."""
from fractions import Fraction
from io import BytesIO

import av
import pytest

from app.errors import ApiError
from app.services.formal_video_probe import probe


def mp4_path(tmp_path, *, audio_seconds=None, audio_start_seconds=0):
    output = BytesIO()
    with av.open(output, "w", format="mp4") as container:
        video = container.add_stream("libx264", rate=10)
        video.width, video.height, video.pix_fmt = 160, 96, "yuv420p"
        audio = None
        if audio_seconds is not None:
            audio = container.add_stream("aac", rate=48000)
            audio.layout = "mono"
        for index in range(20):
            frame = av.VideoFrame(160, 96, "yuv420p")
            frame.pts, frame.time_base = index, Fraction(1, 10)
            for plane in frame.planes:
                plane.update(bytes([128]) * plane.buffer_size)
            for packet in video.encode(frame):
                container.mux(packet)
        for packet in video.encode():
            container.mux(packet)
        if audio is not None:
            samples = audio_seconds * 48000
            for offset in range(0, samples, 1024):
                frame = av.AudioFrame(format="fltp", layout="mono", samples=min(1024, samples - offset))
                frame.sample_rate, frame.time_base = 48000, Fraction(1, 48000)
                frame.pts = audio_start_seconds * 48000 + offset
                for plane in frame.planes:
                    plane.update(bytes(plane.buffer_size))
                for packet in audio.encode(frame):
                    container.mux(packet)
            for packet in audio.encode():
                container.mux(packet)
    path = tmp_path / "timeline.mp4"
    path.write_bytes(output.getvalue())
    return path


@pytest.mark.parametrize("audio_seconds", [None, 2], ids=["video-only", "aligned-aac"])
def test_probe_accepts_two_second_video_with_optional_aligned_aac(tmp_path, audio_seconds):
    path = mp4_path(tmp_path, audio_seconds=audio_seconds)
    duration = probe(path)
    assert 2000 <= duration <= 2030


def test_probe_duration_covers_audio_longer_than_video(tmp_path):
    path = mp4_path(tmp_path, audio_seconds=3)
    with av.open(path) as container:
        assert container.duration / av.time_base == pytest.approx(3, abs=0.03)
        audio = container.streams.audio[0]
        assert float((audio.start_time + audio.duration) * audio.time_base) == pytest.approx(3, abs=0.03)
    duration = probe(path)
    assert 3000 <= duration <= 3030


def test_probe_duration_includes_aac_timestamp_offset(tmp_path):
    path = mp4_path(tmp_path, audio_seconds=2, audio_start_seconds=5)
    with av.open(path) as container:
        assert container.duration / av.time_base == pytest.approx(7, abs=0.03)
        audio = container.streams.audio[0]
        assert float(audio.start_time * audio.time_base) == pytest.approx(5, abs=0.03)
    duration = probe(path)
    assert 7000 <= duration <= 7030


def test_probe_rejects_two_second_video_with_aac_starting_at_65_seconds(tmp_path):
    path = mp4_path(tmp_path, audio_seconds=2, audio_start_seconds=65)
    with av.open(path) as container:
        assert container.duration / av.time_base == pytest.approx(67, abs=0.03)
        video, audio = container.streams.video[0], container.streams.audio[0]
        assert float(video.duration * video.time_base) == pytest.approx(2, abs=0.03)
        assert float(audio.start_time * audio.time_base) == pytest.approx(65, abs=0.03)
    with pytest.raises(ApiError) as rejected:
        probe(path)
    assert rejected.value.status == 422
    assert rejected.value.code == "video_invalid"
