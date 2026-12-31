"""Fast-start video transcoding & poster extraction for zero-buffer web/mobile playback."""

import logging
import shutil
import subprocess
import threading
from pathlib import Path
from typing import Optional, Tuple

logger = logging.getLogger(__name__)


def get_ffmpeg_exe() -> Optional[str]:
    system_ffmpeg = shutil.which("ffmpeg")
    if system_ffmpeg:
        return system_ffmpeg
    try:
        import imageio_ffmpeg
        return imageio_ffmpeg.get_ffmpeg_exe()
    except Exception:
        return None


def probe_video_dimensions(file_path: Path) -> Tuple[Optional[int], Optional[int]]:
    """Read real display width/height (accounting for rotation metadata) via OpenCV/ffmpeg."""
    try:
        import cv2
        cap = cv2.VideoCapture(str(file_path))
        if cap.isOpened():
            w = int(cap.get(cv2.CAP_PROP_FRAME_WIDTH) or 0)
            h = int(cap.get(cv2.CAP_PROP_FRAME_HEIGHT) or 0)
            cap.release()
            if w > 0 and h > 0:
                return w, h
    except Exception:
        pass
    return None, None


def extract_poster_jpg(ffmpeg: str, input_path: Path, poster_path: Path) -> bool:
    """Extract a lightweight crisp JPEG poster frame (max 720px) for instant card loading."""
    poster_path.parent.mkdir(parents=True, exist_ok=True)
    for seek in ("0.5", "0"):
        cmd = [
            ffmpeg,
            "-y",
            "-ss",
            seek,
            "-i",
            str(input_path),
            "-frames:v",
            "1",
            "-vf",
            "scale='if(gte(iw,ih),min(720,iw),-2)':'if(gte(iw,ih),-2,min(720,ih))'",
            "-q:v",
            "5",
            str(poster_path),
        ]
        try:
            res = subprocess.run(cmd, capture_output=True, timeout=60)
            if res.returncode == 0 and poster_path.exists() and poster_path.stat().st_size > 1024:
                return True
        except Exception as exc:
            logger.warning("Poster extraction failed at seek=%s for %s: %s", seek, input_path.name, exc)
    return False


def transcode_faststart_mp4(ffmpeg: str, input_path: Path, output_path: Path) -> bool:
    """Transcode any raw camera MP4/MOV/WEBM to fast-start H.264 (~1.8-2.5 Mbps, moov at front).

    Preserves exact portrait/landscape orientation (max 1280px on longest side) so mobile
    and desktop playback starts almost instantly with zero buffering over tunnels/4G.
    """
    output_path.parent.mkdir(parents=True, exist_ok=True)
    cmd = [
        ffmpeg,
        "-y",
        "-i",
        str(input_path),
        "-vf",
        "scale='if(gte(iw,ih),min(1280,iw),-2)':'if(gte(iw,ih),-2,min(1280,ih))'",
        "-c:v",
        "libx264",
        "-preset",
        "veryfast",
        "-crf",
        "26",
        "-maxrate",
        "2200k",
        "-bufsize",
        "4400k",
        "-g",
        "60",
        "-pix_fmt",
        "yuv420p",
        "-profile:v",
        "main",
        "-level",
        "4.0",
        "-c:a",
        "aac",
        "-b:a",
        "128k",
        "-ac",
        "2",
        "-movflags",
        "+faststart",
        str(output_path),
    ]
    try:
        res = subprocess.run(cmd, capture_output=True, timeout=600)
        if res.returncode == 0 and output_path.exists() and output_path.stat().st_size > 1024:
            return True
        logger.warning(
            "ffmpeg transcode failed for %s (code %s): %s",
            input_path.name,
            res.returncode,
            (res.stderr or b"")[-500:].decode("utf-8", errors="ignore"),
        )
    except Exception as exc:
        logger.warning("ffmpeg transcode exception for %s: %s", input_path.name, exc)
    return False


def optimize_studio_video(video_id: str) -> None:
    """Background worker: transcode an uploaded local video to fast-start MP4 + generate poster."""
    from app.database import SessionLocal
    from app.models import StudioVideo
    from app.services.storage_service import storage_service

    ffmpeg = get_ffmpeg_exe()
    if not ffmpeg:
        logger.warning("ffmpeg unavailable; skipping video optimization for %s", video_id)
        return

    db = SessionLocal()
    try:
        video = db.query(StudioVideo).filter(StudioVideo.id == video_id).first()
        if not video or video.source_type != "upload" or not video.storage_key:
            return
        if (video.storage_provider or "local") != "local":
            return

        orig_path = storage_service.get_local_file_path(video.storage_key, "local")
        if not orig_path or not orig_path.exists():
            return

        poster_key = f"showcase/posters/{video.owner_id}/{video.id}.jpg"
        poster_path = storage_service._local_path(poster_key)

        if not poster_path.exists():
            if extract_poster_jpg(ffmpeg, orig_path, poster_path):
                video.poster_storage_key = poster_key
                db.commit()

        # Transcode to optimized H.264 faststart MP4
        tmp_mp4_path = orig_path.with_name(f"{video.id}.web.tmp.mp4")
        final_mp4_key = f"showcase/videos/{video.owner_id}/{video.id}.mp4"
        final_mp4_path = storage_service._local_path(final_mp4_key)

        logger.info(
            "Optimizing video %s (%s, %.1f MB) for instant streaming...",
            video.id,
            video.title,
            orig_path.stat().st_size / (1024 * 1024),
        )
        ok = transcode_faststart_mp4(ffmpeg, orig_path, tmp_mp4_path)
        if ok:
            old_size = orig_path.stat().st_size
            new_size = tmp_mp4_path.stat().st_size
            # Always keep faststart MP4 when smaller OR converting from non-MP4 (e.g. .mov)
            if new_size < old_size or orig_path.suffix.lower() != ".mp4":
                if final_mp4_path.exists() and final_mp4_path != orig_path:
                    final_mp4_path.unlink(missing_ok=True)
                tmp_mp4_path.replace(final_mp4_path)
                if orig_path != final_mp4_path and orig_path.exists():
                    orig_path.unlink(missing_ok=True)
                video.storage_key = final_mp4_key
                video.mime_type = "video/mp4"
                video.file_size_bytes = final_mp4_path.stat().st_size
                logger.info(
                    "Optimized video %s: %.1f MB -> %.1f MB (%.1fx smaller, +faststart)",
                    video.id,
                    old_size / (1024 * 1024),
                    new_size / (1024 * 1024),
                    old_size / max(1, new_size),
                )
            else:
                tmp_mp4_path.unlink(missing_ok=True)

            # Re-measure real display dimensions after rotation normalization by ffmpeg
            w, h = probe_video_dimensions(final_mp4_path if final_mp4_path.exists() else orig_path)
            if w and h:
                video.width = w
                video.height = h
            # Ensure poster uses final clean video if missing
            if not poster_path.exists():
                if extract_poster_jpg(ffmpeg, final_mp4_path if final_mp4_path.exists() else orig_path, poster_path):
                    video.poster_storage_key = poster_key
            db.commit()
        else:
            tmp_mp4_path.unlink(missing_ok=True)
    except Exception as exc:
        logger.exception("Error optimizing video %s: %s", video_id, exc)
        db.rollback()
    finally:
        db.close()


def enqueue_video_optimization(video_id: str) -> None:
    threading.Thread(
        target=optimize_studio_video,
        args=(video_id,),
        daemon=True,
        name=f"video-opt-{video_id[:8]}",
    ).start()
