import React, { useCallback, useEffect, useRef, useState } from 'react';
import {
  AlertCircle,
  CheckCircle2,
  Eye,
  EyeOff,
  Film,
  Loader2,
  MessageCircle,
  Pencil,
  Plus,
  Save,
  Sparkles,
  Star,
  Trash2,
  UploadCloud,
  X,
} from 'lucide-react';
import { extractErrorMessage, getStoredToken, showcaseApi } from '../api/client.js';
import Navbar from '../components/Navbar.jsx';
import LoadingSpinner from '../components/LoadingSpinner.jsx';
import ApiImage from '../components/ApiImage.jsx';
import { resolveVideoSource } from '../components/StudioShowcaseSection.jsx';

export default function StudioShowcasePage() {
  const videoFileRef = useRef(null);
  const logoFileRef = useRef(null);
  const [loading, setLoading] = useState(true);
  const [logoUrl, setLogoUrl] = useState('');
  const [uploadingLogo, setUploadingLogo] = useState(false);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');

  const [studioName, setStudioName] = useState('');
  const [profile, setProfile] = useState({
    tagline: '',
    phone: '',
    whatsapp: '',
    email: '',
    instagram_url: '',
    youtube_url: '',
    website_url: '',
    address: '',
  });
  const [savingProfile, setSavingProfile] = useState(false);

  const [videos, setVideos] = useState([]);
  const [videoMode, setVideoMode] = useState('url'); // url | upload
  const [videoForm, setVideoForm] = useState({
    title: '',
    category: 'Wedding Film',
    description: '',
    video_url: '',
    sort_order: 0,
  });
  const [videoFile, setVideoFile] = useState(null);
  const [uploadingVideo, setUploadingVideo] = useState(false);
  const [videoProgress, setVideoProgress] = useState(0);
  const [editingVideoId, setEditingVideoId] = useState(null);
  const [editVideoForm, setEditVideoForm] = useState({
    title: '',
    category: '',
    description: '',
    video_url: '',
  });
  const [savingEditVideo, setSavingEditVideo] = useState(false);

  const [packages, setPackages] = useState([]);
  const [pkgForm, setPkgForm] = useState({
    name: '',
    price_label: '',
    subtitle: '',
    featuresText: '',
    is_featured: false,
    sort_order: 0,
  });
  const [savingPkg, setSavingPkg] = useState(false);

  const flashNotice = (msg) => {
    setNotice(msg);
    setError('');
    setTimeout(() => setNotice(''), 4000);
  };

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const data = await showcaseApi.get();
      setStudioName(data.studio_name || '');
      setLogoUrl(data.profile?.logo_url || '');
      setProfile({
        tagline: data.profile?.tagline || '',
        phone: data.profile?.phone || '',
        whatsapp: data.profile?.whatsapp || '',
        email: data.profile?.email || '',
        instagram_url: data.profile?.instagram_url || '',
        youtube_url: data.profile?.youtube_url || '',
        website_url: data.profile?.website_url || '',
        address: data.profile?.address || '',
      });
      setVideos(data.videos || []);
      setPackages(data.packages || []);
      setError('');
    } catch (err) {
      setError(extractErrorMessage(err, 'Failed to load studio showcase settings.'));
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    load();
  }, [load]);

  const handleSaveProfile = async (e) => {
    e.preventDefault();
    setSavingProfile(true);
    try {
      const saved = await showcaseApi.saveProfile(profile);
      setLogoUrl(saved.logo_url || '');
      setProfile({
        tagline: saved.tagline || '',
        phone: saved.phone || '',
        whatsapp: saved.whatsapp || '',
        email: saved.email || '',
        instagram_url: saved.instagram_url || '',
        youtube_url: saved.youtube_url || '',
        website_url: saved.website_url || '',
        address: saved.address || '',
      });
      flashNotice('Contact & branding details saved. Guests see them immediately!');
    } catch (err) {
      setError(extractErrorMessage(err, 'Could not save contact details.'));
    } finally {
      setSavingProfile(false);
    }
  };

  const handleUploadLogo = async (e) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setUploadingLogo(true);
    setError('');
    try {
      const saved = await showcaseApi.uploadLogo(file);
      setLogoUrl(saved.logo_url || '');
      flashNotice('Studio logo uploaded! Guests see it immediately.');
    } catch (err) {
      setError(extractErrorMessage(err, 'Failed to upload studio logo.'));
    } finally {
      setUploadingLogo(false);
      e.target.value = '';
    }
  };

  const handleDeleteLogo = async () => {
    if (!window.confirm('Remove your uploaded studio logo?')) return;
    setUploadingLogo(true);
    try {
      await showcaseApi.deleteLogo();
      setLogoUrl('');
      flashNotice('Studio logo removed.');
    } catch (err) {
      setError(extractErrorMessage(err, 'Failed to remove studio logo.'));
    } finally {
      setUploadingLogo(false);
    }
  };

  const handleAddVideo = async (e) => {
    e.preventDefault();
    setUploadingVideo(true);
    setVideoProgress(0);
    setError('');
    try {
      if (videoMode === 'upload') {
        if (!videoFile) {
          setError('Please pick an MP4, WEBM, MOV, or M4V video file to upload.');
          setUploadingVideo(false);
          return;
        }
        if (videoFile.size > 500 * 1024 * 1024) {
          setError('Video exceeds the maximum allowed size of 500 MB.');
          setUploadingVideo(false);
          return;
        }
        const fd = new FormData();
        fd.append('file', videoFile);
        fd.append('title', videoForm.title);
        if (videoForm.category) fd.append('category', videoForm.category);
        if (videoForm.description) fd.append('description', videoForm.description);
        fd.append('sort_order', String(Number(videoForm.sort_order) || 0));
        fd.append('is_active', 'true');
        const created = await showcaseApi.uploadVideo(fd, (pct) => setVideoProgress(pct));
        setVideos((prev) => [...prev, created]);
        setVideoFile(null);
        if (videoFileRef.current) videoFileRef.current.value = '';
      } else {
        const created = await showcaseApi.addVideoLink({
          title: videoForm.title,
          category: videoForm.category || null,
          description: videoForm.description || null,
          video_url: videoForm.video_url,
          sort_order: Number(videoForm.sort_order) || 0,
          is_active: true,
        });
        setVideos((prev) => [...prev, created]);
      }
      setVideoForm({ title: '', category: 'Wedding Film', description: '', video_url: '', sort_order: 0 });
      flashNotice('Demo video added to your guest showcase!');
    } catch (err) {
      setError(extractErrorMessage(err, 'Failed to add video.'));
    } finally {
      setUploadingVideo(false);
      setVideoProgress(0);
    }
  };

  const handleToggleVideo = async (video) => {
    try {
      const updated = await showcaseApi.updateVideo(video.id, { is_active: !video.is_active });
      setVideos((prev) => prev.map((v) => (v.id === video.id ? updated : v)));
    } catch (err) {
      setError(extractErrorMessage(err, 'Could not update video status.'));
    }
  };

  const handleStartEditVideo = (video) => {
    setEditingVideoId(video.id);
    setEditVideoForm({
      title: video.title || '',
      category: video.category || '',
      description: video.description || '',
      video_url: video.video_url || '',
    });
  };

  const handleSaveEditVideo = async (e, video) => {
    e.preventDefault();
    setSavingEditVideo(true);
    setError('');
    try {
      const payload = {
        title: editVideoForm.title.trim(),
        category: editVideoForm.category.trim() || null,
        description: editVideoForm.description.trim() || null,
      };
      if (video.source_type === 'url' && editVideoForm.video_url.trim()) {
        payload.video_url = editVideoForm.video_url.trim();
      }
      const updated = await showcaseApi.updateVideo(video.id, payload);
      setVideos((prev) => prev.map((v) => (v.id === video.id ? updated : v)));
      setEditingVideoId(null);
      flashNotice('Video details updated.');
    } catch (err) {
      setError(extractErrorMessage(err, 'Could not update video details.'));
    } finally {
      setSavingEditVideo(false);
    }
  };

  const handleDeleteVideo = async (video) => {
    if (!window.confirm(`Remove video "${video.title}"?`)) return;
    try {
      await showcaseApi.deleteVideo(video.id);
      setVideos((prev) => prev.filter((v) => v.id !== video.id));
      flashNotice('Video removed.');
    } catch (err) {
      setError(extractErrorMessage(err, 'Failed to delete video.'));
    }
  };

  const handleAddPackage = async (e) => {
    e.preventDefault();
    setSavingPkg(true);
    setError('');
    try {
      const features = pkgForm.featuresText
        .split('\n')
        .map((s) => s.trim())
        .filter(Boolean);
      const created = await showcaseApi.createPackage({
        name: pkgForm.name,
        price_label: pkgForm.price_label,
        subtitle: pkgForm.subtitle || null,
        features,
        is_featured: pkgForm.is_featured,
        is_active: true,
        sort_order: Number(pkgForm.sort_order) || 0,
      });
      setPackages((prev) => [...prev, created]);
      setPkgForm({ name: '', price_label: '', subtitle: '', featuresText: '', is_featured: false, sort_order: 0 });
      flashNotice('Wedding package added to your guest showcase!');
    } catch (err) {
      setError(extractErrorMessage(err, 'Could not add package.'));
    } finally {
      setSavingPkg(false);
    }
  };

  const handleTogglePackage = async (pkg, field) => {
    try {
      const updated = await showcaseApi.updatePackage(pkg.id, { [field]: !pkg[field] });
      setPackages((prev) => prev.map((p) => (p.id === pkg.id ? updated : p)));
    } catch (err) {
      setError(extractErrorMessage(err, 'Could not update package.'));
    }
  };

  const handleDeletePackage = async (pkg) => {
    if (!window.confirm(`Delete package "${pkg.name}"?`)) return;
    try {
      await showcaseApi.deletePackage(pkg.id);
      setPackages((prev) => prev.filter((p) => p.id !== pkg.id));
      flashNotice('Package deleted.');
    } catch (err) {
      setError(extractErrorMessage(err, 'Failed to delete package.'));
    }
  };

  return (
    <div className="min-h-dvh bg-[#FBF9F4] flex flex-col">
      <Navbar />

      <main className="flex-1 max-w-6xl w-full mx-auto px-4 sm:px-6 lg:px-8 py-8 sm:py-12 space-y-10">
        <div>
          <p className="text-xs uppercase tracking-[0.22em] text-[#B89352] font-semibold">
            {studioName || 'Studio Branding'}
          </p>
          <h1 className="font-serif text-4xl sm:text-5xl font-semibold text-[#1F1B16] mt-1">
            Guest Showcase &amp; Packages
          </h1>
          <p className="text-sm text-[#6F6559] mt-1 max-w-2xl">
            Add demo wedding videos, photography packages, and your contact details. Everything
            active here automatically appears below the selfie finder on every guest QR page.
          </p>
        </div>

        {notice && (
          <div className="rounded-xl bg-emerald-50 border border-emerald-200 p-3.5 text-sm text-emerald-700 flex items-center gap-2">
            <CheckCircle2 className="w-4 h-4 shrink-0" />
            {notice}
          </div>
        )}
        {error && (
          <div className="rounded-xl bg-rose-50 border border-rose-200 p-3.5 text-sm text-rose-700 flex items-center gap-2">
            <AlertCircle className="w-4 h-4 shrink-0" />
            {error}
          </div>
        )}

        {loading ? (
          <div className="card-luxury p-12">
            <LoadingSpinner label="Loading studio showcase..." />
          </div>
        ) : (
          <>
            {/* 1. CONTACT & BRANDING */}
            <section className="card-luxury p-6 sm:p-8 space-y-5">
              <div>
                <h2 className="font-serif text-3xl font-semibold text-[#1F1B16] inline-flex items-center gap-2">
                  <MessageCircle className="w-5 h-5 text-[#A6803B]" />
                  Studio Contact Details
                </h2>
                <p className="text-xs text-[#6F6559] mt-1">
                  Package inquiry buttons automatically open WhatsApp, phone, or email based on what
                  you configure here.
                </p>
              </div>

              {/* Studio Logo Uploader */}
              <div className="rounded-2xl bg-[#FBF9F4] border border-[#E7DFD1] p-4 sm:p-5 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
                <div className="flex items-center gap-4">
                  <div className="w-16 h-16 rounded-full bg-white border-2 border-[#D4B47A] overflow-hidden flex items-center justify-center shrink-0 shadow-sm">
                    {logoUrl ? (
                      <ApiImage
                        src={logoUrl}
                        alt={`${studioName || 'Studio'} logo`}
                        className="w-full h-full object-cover"
                      />
                    ) : (
                      <span className="text-[10px] font-semibold text-[#8A7E70] text-center px-1">
                        No logo
                      </span>
                    )}
                  </div>
                  <div>
                    <p className="text-sm font-semibold text-[#1F1B16]">Studio Logo</p>
                    <p className="text-xs text-[#6F6559]">
                      PNG, JPG, or WEBP (max 5 MB). Displayed in the guest page header.
                    </p>
                  </div>
                </div>
                <div className="flex items-center gap-2 shrink-0">
                  <input
                    ref={logoFileRef}
                    type="file"
                    accept=".png,.jpg,.jpeg,.webp,image/png,image/jpeg,image/webp"
                    onChange={handleUploadLogo}
                    className="hidden"
                  />
                  <button
                    type="button"
                    disabled={uploadingLogo}
                    onClick={() => logoFileRef.current?.click()}
                    className="btn-ivory px-4 py-2 text-xs inline-flex items-center gap-1.5"
                  >
                    {uploadingLogo ? (
                      <Loader2 className="w-3.5 h-3.5 animate-spin" />
                    ) : (
                      <UploadCloud className="w-3.5 h-3.5 text-[#A6803B]" />
                    )}
                    {logoUrl ? 'Change Logo' : 'Upload Logo'}
                  </button>
                  {logoUrl && (
                    <button
                      type="button"
                      disabled={uploadingLogo}
                      onClick={handleDeleteLogo}
                      className="p-2 rounded-full border border-[#E7DFD1] bg-white hover:bg-rose-50 text-[#6F6559] hover:text-rose-600"
                      title="Remove logo"
                      aria-label="Remove logo"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                    </button>
                  )}
                </div>
              </div>

              <form onSubmit={handleSaveProfile} className="space-y-4">
                <div>
                  <label className="block text-xs font-semibold text-[#4F473E] mb-1">
                    Short Studio Tagline / About
                  </label>
                  <input
                    type="text"
                    value={profile.tagline}
                    onChange={(e) => setProfile({ ...profile, tagline: e.target.value })}
                    placeholder="Capturing timeless weddings, candid films, and royal celebrations."
                    className="input-luxury"
                  />
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
                  <div>
                    <label className="block text-xs font-semibold text-[#4F473E] mb-1">
                      Phone Number
                    </label>
                    <input
                      type="text"
                      value={profile.phone}
                      onChange={(e) => setProfile({ ...profile, phone: e.target.value })}
                      placeholder="+91 98765 43210"
                      className="input-luxury"
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-semibold text-[#4F473E] mb-1">
                      WhatsApp (with country code)
                    </label>
                    <input
                      type="text"
                      value={profile.whatsapp}
                      onChange={(e) => setProfile({ ...profile, whatsapp: e.target.value })}
                      placeholder="919876543210"
                      className="input-luxury"
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-semibold text-[#4F473E] mb-1">
                      Booking Email
                    </label>
                    <input
                      type="email"
                      value={profile.email}
                      onChange={(e) => setProfile({ ...profile, email: e.target.value })}
                      placeholder="bookings@yourstudio.com"
                      className="input-luxury"
                    />
                  </div>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
                  <div>
                    <label className="block text-xs font-semibold text-[#4F473E] mb-1">
                      Instagram URL
                    </label>
                    <input
                      type="url"
                      value={profile.instagram_url}
                      onChange={(e) => setProfile({ ...profile, instagram_url: e.target.value })}
                      placeholder="https://instagram.com/yourstudio"
                      className="input-luxury"
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-semibold text-[#4F473E] mb-1">
                      YouTube URL
                    </label>
                    <input
                      type="url"
                      value={profile.youtube_url}
                      onChange={(e) => setProfile({ ...profile, youtube_url: e.target.value })}
                      placeholder="https://youtube.com/@yourstudio"
                      className="input-luxury"
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-semibold text-[#4F473E] mb-1">
                      Website URL
                    </label>
                    <input
                      type="url"
                      value={profile.website_url}
                      onChange={(e) => setProfile({ ...profile, website_url: e.target.value })}
                      placeholder="https://yourstudio.com"
                      className="input-luxury"
                    />
                  </div>
                </div>

                <div>
                  <label className="block text-xs font-semibold text-[#4F473E] mb-1">
                    Studio Address / City
                  </label>
                  <input
                    type="text"
                    value={profile.address}
                    onChange={(e) => setProfile({ ...profile, address: e.target.value })}
                    placeholder="Kovuru, Andhra Pradesh • Available for destination weddings"
                    className="input-luxury"
                  />
                </div>

                <div className="flex justify-end">
                  <button
                    type="submit"
                    disabled={savingProfile}
                    className="btn-gold px-6 py-2.5 text-xs inline-flex items-center gap-2"
                  >
                    {savingProfile ? (
                      <Loader2 className="w-4 h-4 animate-spin" />
                    ) : (
                      <Save className="w-4 h-4" />
                    )}
                    Save Contact Details
                  </button>
                </div>
              </form>
            </section>

            {/* 2. DEMO VIDEOS */}
            <section className="card-luxury p-6 sm:p-8 space-y-6">
              <div>
                <h2 className="font-serif text-3xl font-semibold text-[#1F1B16] inline-flex items-center gap-2">
                  <Film className="w-5 h-5 text-[#A6803B]" />
                  Demo Videos &amp; Reels ({videos.length})
                </h2>
                <p className="text-xs text-[#6F6559] mt-1">
                  Paste YouTube / Vimeo / MP4 links, or upload MP4/WEBM/MOV highlight videos
                  (up to 500 MB each).
                </p>
              </div>

              <form
                onSubmit={handleAddVideo}
                className="rounded-2xl bg-[#FBF9F4] border border-[#E7DFD1] p-5 space-y-4"
              >
                <div className="inline-flex p-1 rounded-full bg-white border border-[#E7DFD1] text-xs font-semibold">
                  <button
                    type="button"
                    onClick={() => setVideoMode('url')}
                    className={`px-4 py-1.5 rounded-full transition-colors ${
                      videoMode === 'url' ? 'bg-[#1F1B16] text-white' : 'text-[#6F6559]'
                    }`}
                  >
                    YouTube / Vimeo / URL
                  </button>
                  <button
                    type="button"
                    onClick={() => setVideoMode('upload')}
                    className={`px-4 py-1.5 rounded-full transition-colors ${
                      videoMode === 'upload' ? 'bg-[#1F1B16] text-white' : 'text-[#6F6559]'
                    }`}
                  >
                    Upload Video File
                  </button>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
                  <div className="sm:col-span-2">
                    <label className="block text-xs font-semibold text-[#4F473E] mb-1">
                      Video Title
                    </label>
                    <input
                      type="text"
                      required
                      value={videoForm.title}
                      onChange={(e) => setVideoForm({ ...videoForm, title: e.target.value })}
                      placeholder="Royal Telugu Wedding Teaser"
                      className="input-luxury"
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-semibold text-[#4F473E] mb-1">
                      Category
                    </label>
                    <input
                      type="text"
                      value={videoForm.category}
                      onChange={(e) => setVideoForm({ ...videoForm, category: e.target.value })}
                      placeholder="Wedding Film"
                      className="input-luxury"
                    />
                  </div>
                </div>

                {videoMode === 'url' ? (
                  <div>
                    <label className="block text-xs font-semibold text-[#4F473E] mb-1">
                      Video URL (YouTube, Vimeo, or direct .mp4)
                    </label>
                    <input
                      type="url"
                      required
                      value={videoForm.video_url}
                      onChange={(e) => setVideoForm({ ...videoForm, video_url: e.target.value })}
                      placeholder="https://www.youtube.com/watch?v=..."
                      className="input-luxury"
                    />
                  </div>
                ) : (
                  <div>
                    <label className="block text-xs font-semibold text-[#4F473E] mb-1">
                      Select Video File (.mp4, .webm, .mov, .m4v — max 500 MB)
                    </label>
                    <input
                      ref={videoFileRef}
                      type="file"
                      accept=".mp4,.webm,.mov,.m4v,video/mp4,video/webm,video/quicktime"
                      onChange={(e) => setVideoFile(e.target.files?.[0] || null)}
                      className="input-luxury"
                    />
                    {uploadingVideo && videoProgress > 0 && (
                      <div className="mt-2 h-2 rounded-full bg-[#EFE5D1] overflow-hidden">
                        <div
                          className="h-full bg-[#B89352] transition-all"
                          style={{ width: `${videoProgress}%` }}
                        />
                      </div>
                    )}
                  </div>
                )}

                <div>
                  <label className="block text-xs font-semibold text-[#4F473E] mb-1">
                    Short Description (Optional)
                  </label>
                  <input
                    type="text"
                    value={videoForm.description}
                    onChange={(e) => setVideoForm({ ...videoForm, description: e.target.value })}
                    placeholder="Cinematic 4K highlights featuring drone & candid coverage."
                    className="input-luxury"
                  />
                </div>

                <div className="flex justify-end">
                  <button
                    type="submit"
                    disabled={uploadingVideo}
                    className="btn-gold px-6 py-2.5 text-xs inline-flex items-center gap-2"
                  >
                    {uploadingVideo ? (
                      <Loader2 className="w-4 h-4 animate-spin" />
                    ) : videoMode === 'upload' ? (
                      <UploadCloud className="w-4 h-4" />
                    ) : (
                      <Plus className="w-4 h-4" />
                    )}
                    {uploadingVideo
                      ? videoMode === 'upload'
                        ? `Uploading (${videoProgress}%)`
                        : 'Saving...'
                      : 'Add Demo Video'}
                  </button>
                </div>
              </form>

              {videos.length === 0 ? (
                <p className="text-sm text-[#6F6559] text-center py-4">
                  No demo videos added yet. Add a YouTube/Vimeo link or upload a clip above.
                </p>
              ) : (
                <div className="grid grid-cols-1 md:grid-cols-2 gap-5">
                  {videos.map((video) => {
                    const resolved = resolveVideoSource(video);
                    const authToken = getStoredToken();
                    const withAuth = (url) => {
                      if (!url || !authToken || !url.includes('/api/showcase/videos/')) return url;
                      if (url.includes('auth=') || url.includes('token=')) return url;
                      return `${url}${url.includes('?') ? '&' : '?'}auth=${encodeURIComponent(authToken)}`;
                    };
                    const previewSrc = withAuth(resolved.src);
                    const previewPoster = withAuth(resolved.thumbnail);
                    return (
                      <article
                        key={video.id}
                        className={`rounded-2xl border overflow-hidden bg-white ${
                          video.is_active ? 'border-[#E7DFD1]' : 'border-dashed border-stone-300 opacity-70'
                        }`}
                      >
                        <div className="bg-[#191612] flex items-center justify-center max-h-[320px] overflow-hidden">
                          {resolved.type === 'iframe' ? (
                            <iframe
                              src={resolved.src.replace('autoplay=1', 'autoplay=0')}
                              title={video.title}
                              loading="lazy"
                              className="w-full aspect-video border-0"
                              allowFullScreen
                            />
                          ) : resolved.type === 'video' ? (
                            <video
                              src={previewPoster ? previewSrc : `${previewSrc}#t=0.5`}
                              poster={previewPoster || undefined}
                              controls
                              playsInline
                              preload={previewPoster ? 'none' : 'metadata'}
                              className="max-h-[320px] w-auto h-auto max-w-full object-contain bg-black"
                            />
                          ) : (
                            <div className="w-full py-10 flex items-center justify-center text-xs text-[#D8CFC2] p-4 truncate">
                              {video.video_url}
                            </div>
                          )}
                        </div>
                        {editingVideoId === video.id ? (
                          <form
                            onSubmit={(e) => handleSaveEditVideo(e, video)}
                            className="p-4 space-y-3 bg-[#FBF9F4] border-t border-[#E7DFD1]"
                          >
                            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                              <div>
                                <label className="block text-[11px] font-semibold text-[#4F473E] mb-1">
                                  Title
                                </label>
                                <input
                                  type="text"
                                  required
                                  value={editVideoForm.title}
                                  onChange={(e) =>
                                    setEditVideoForm({ ...editVideoForm, title: e.target.value })
                                  }
                                  className="input-luxury py-2 text-xs"
                                />
                              </div>
                              <div>
                                <label className="block text-[11px] font-semibold text-[#4F473E] mb-1">
                                  Category
                                </label>
                                <input
                                  type="text"
                                  value={editVideoForm.category}
                                  onChange={(e) =>
                                    setEditVideoForm({ ...editVideoForm, category: e.target.value })
                                  }
                                  className="input-luxury py-2 text-xs"
                                />
                              </div>
                            </div>
                            {video.source_type === 'url' && (
                              <div>
                                <label className="block text-[11px] font-semibold text-[#4F473E] mb-1">
                                  Video URL
                                </label>
                                <input
                                  type="url"
                                  required
                                  value={editVideoForm.video_url}
                                  onChange={(e) =>
                                    setEditVideoForm({ ...editVideoForm, video_url: e.target.value })
                                  }
                                  className="input-luxury py-2 text-xs"
                                />
                              </div>
                            )}
                            <div>
                              <label className="block text-[11px] font-semibold text-[#4F473E] mb-1">
                                Description (Optional)
                              </label>
                              <input
                                type="text"
                                value={editVideoForm.description}
                                onChange={(e) =>
                                  setEditVideoForm({
                                    ...editVideoForm,
                                    description: e.target.value,
                                  })
                                }
                                placeholder="Short description shown to guests"
                                className="input-luxury py-2 text-xs"
                              />
                            </div>
                            <div className="flex items-center justify-end gap-2 pt-1">
                              <button
                                type="button"
                                onClick={() => setEditingVideoId(null)}
                                className="btn-ivory px-3.5 py-1.5 text-xs inline-flex items-center gap-1"
                              >
                                <X className="w-3.5 h-3.5" />
                                Cancel
                              </button>
                              <button
                                type="submit"
                                disabled={savingEditVideo}
                                className="btn-gold px-4 py-1.5 text-xs inline-flex items-center gap-1.5"
                              >
                                {savingEditVideo ? (
                                  <Loader2 className="w-3.5 h-3.5 animate-spin" />
                                ) : (
                                  <Save className="w-3.5 h-3.5" />
                                )}
                                Save
                              </button>
                            </div>
                          </form>
                        ) : (
                          <div className="p-4 flex items-center justify-between gap-3">
                            <div className="min-w-0">
                              <p className="text-sm font-semibold text-[#1F1B16] truncate">
                                {video.title}
                              </p>
                              <p className="text-[11px] text-[#7D7265]">
                                {video.category || 'Film'} • {video.source_type === 'upload' ? 'Uploaded file' : 'External link'}
                              </p>
                              {video.description && (
                                <p className="text-[11px] text-[#8E8274] truncate mt-0.5">
                                  {video.description}
                                </p>
                              )}
                            </div>
                            <div className="flex items-center gap-1 shrink-0">
                              <button
                                type="button"
                                onClick={() => handleStartEditVideo(video)}
                                title="Edit video text"
                                aria-label="Edit video text"
                                className="p-2 rounded-lg hover:bg-[#F4EFE6] text-[#6F6559] hover:text-[#A6803B]"
                              >
                                <Pencil className="w-4 h-4" />
                              </button>
                              <button
                                type="button"
                                onClick={() => handleToggleVideo(video)}
                                title={video.is_active ? 'Hide from guests' : 'Show to guests'}
                                aria-label={video.is_active ? 'Hide from guests' : 'Show to guests'}
                                className="p-2 rounded-lg hover:bg-[#F4EFE6] text-[#6F6559]"
                              >
                                {video.is_active ? <Eye className="w-4 h-4 text-emerald-600" /> : <EyeOff className="w-4 h-4" />}
                              </button>
                              <button
                                type="button"
                                onClick={() => handleDeleteVideo(video)}
                                title="Delete video"
                                aria-label="Delete video"
                                className="p-2 rounded-lg hover:bg-rose-50 text-[#6F6559] hover:text-rose-600"
                              >
                                <Trash2 className="w-4 h-4" />
                              </button>
                            </div>
                          </div>
                        )}
                      </article>
                    );
                  })}
                </div>
              )}
            </section>

            {/* 3. PACKAGES */}
            <section className="card-luxury p-6 sm:p-8 space-y-6">
              <div>
                <h2 className="font-serif text-3xl font-semibold text-[#1F1B16] inline-flex items-center gap-2">
                  <Sparkles className="w-5 h-5 text-[#A6803B]" />
                  Photography Packages ({packages.length})
                </h2>
                <p className="text-xs text-[#6F6559] mt-1">
                  List one deliverable per line. Highlight your best-selling package with the
                  Popular badge.
                </p>
              </div>

              <form
                onSubmit={handleAddPackage}
                className="rounded-2xl bg-[#FBF9F4] border border-[#E7DFD1] p-5 space-y-4"
              >
                <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
                  <div>
                    <label className="block text-xs font-semibold text-[#4F473E] mb-1">
                      Package Name
                    </label>
                    <input
                      type="text"
                      required
                      value={pkgForm.name}
                      onChange={(e) => setPkgForm({ ...pkgForm, name: e.target.value })}
                      placeholder="Signature Royal Package"
                      className="input-luxury"
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-semibold text-[#4F473E] mb-1">
                      Price Label
                    </label>
                    <input
                      type="text"
                      required
                      value={pkgForm.price_label}
                      onChange={(e) => setPkgForm({ ...pkgForm, price_label: e.target.value })}
                      placeholder="₹75,000"
                      className="input-luxury"
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-semibold text-[#4F473E] mb-1">
                      Subtitle / Coverage
                    </label>
                    <input
                      type="text"
                      value={pkgForm.subtitle}
                      onChange={(e) => setPkgForm({ ...pkgForm, subtitle: e.target.value })}
                      placeholder="2 Days • Haldi + Wedding"
                      className="input-luxury"
                    />
                  </div>
                </div>

                <div>
                  <label className="block text-xs font-semibold text-[#4F473E] mb-1">
                    Included Features (one per line)
                  </label>
                  <textarea
                    rows={4}
                    value={pkgForm.featuresText}
                    onChange={(e) => setPkgForm({ ...pkgForm, featuresText: e.target.value })}
                    placeholder={
                      'Candid & Traditional Photography\n4K Cinematic Wedding Film & Teaser\nDrone Coverage\nPremium Printed Album (40 Sheets)\nAI Face-Finder QR Gallery'
                    }
                    className="input-luxury resize-none"
                  />
                </div>

                <div className="flex flex-wrap items-center justify-between gap-3">
                  <label className="inline-flex items-center gap-2 text-xs font-medium text-[#4F473E] cursor-pointer">
                    <input
                      type="checkbox"
                      checked={pkgForm.is_featured}
                      onChange={(e) => setPkgForm({ ...pkgForm, is_featured: e.target.checked })}
                      className="w-4 h-4 accent-[#A6803B] rounded"
                    />
                    Highlight as &ldquo;Most Popular&rdquo; package
                  </label>

                  <button
                    type="submit"
                    disabled={savingPkg}
                    className="btn-gold px-6 py-2.5 text-xs inline-flex items-center gap-2"
                  >
                    {savingPkg ? (
                      <Loader2 className="w-4 h-4 animate-spin" />
                    ) : (
                      <Plus className="w-4 h-4" />
                    )}
                    Add Package
                  </button>
                </div>
              </form>

              {packages.length === 0 ? (
                <p className="text-sm text-[#6F6559] text-center py-4">
                  No photography packages added yet. Create your first package above.
                </p>
              ) : (
                <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-5">
                  {packages.map((pkg) => (
                    <article
                      key={pkg.id}
                      className={`rounded-2xl border p-5 flex flex-col justify-between gap-4 bg-white ${
                        pkg.is_active ? 'border-[#E7DFD1]' : 'border-dashed border-stone-300 opacity-70'
                      }`}
                    >
                      <div className="space-y-2">
                        <div className="flex items-start justify-between gap-2">
                          <h3 className="font-serif text-2xl font-semibold text-[#1F1B16]">
                            {pkg.name}
                          </h3>
                          {pkg.is_featured && (
                            <span className="px-2 py-0.5 rounded-full bg-[#EFE5D1] text-[#8C6A2E] text-[10px] font-semibold">
                              Popular
                            </span>
                          )}
                        </div>
                        <p className="font-serif text-3xl font-semibold text-[#A6803B]">
                          {pkg.price_label}
                        </p>
                        {pkg.subtitle && <p className="text-xs text-[#6F6559]">{pkg.subtitle}</p>}
                        {pkg.features?.length > 0 && (
                          <ul className="text-xs text-[#4F473E] space-y-1 pt-2 list-disc pl-4">
                            {pkg.features.map((f, i) => (
                              <li key={i}>{f}</li>
                            ))}
                          </ul>
                        )}
                      </div>

                      <div className="flex items-center justify-end gap-1.5 pt-2 border-t border-[#F4EFE6]">
                        <button
                          type="button"
                          onClick={() => handleTogglePackage(pkg, 'is_featured')}
                          title="Toggle Popular highlight"
                          className="p-2 rounded-lg hover:bg-[#F4EFE6] text-[#6F6559]"
                        >
                          <Star
                            className={`w-4 h-4 ${
                              pkg.is_featured ? 'fill-[#C5A059] text-[#C5A059]' : ''
                            }`}
                          />
                        </button>
                        <button
                          type="button"
                          onClick={() => handleTogglePackage(pkg, 'is_active')}
                          title={pkg.is_active ? 'Hide from guests' : 'Show to guests'}
                          className="p-2 rounded-lg hover:bg-[#F4EFE6] text-[#6F6559]"
                        >
                          {pkg.is_active ? (
                            <Eye className="w-4 h-4 text-emerald-600" />
                          ) : (
                            <EyeOff className="w-4 h-4" />
                          )}
                        </button>
                        <button
                          type="button"
                          onClick={() => handleDeletePackage(pkg)}
                          title="Delete package"
                          className="p-2 rounded-lg hover:bg-rose-50 text-[#6F6559] hover:text-rose-600"
                        >
                          <Trash2 className="w-4 h-4" />
                        </button>
                      </div>
                    </article>
                  ))}
                </div>
              )}
            </section>
          </>
        )}
      </main>
    </div>
  );
}
