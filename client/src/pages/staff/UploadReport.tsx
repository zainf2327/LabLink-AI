import React, { useState, useEffect, useRef } from 'react';
import { useParams, useNavigate, Link } from 'react-router-dom';
import { 
  FileCheck, ArrowLeft, Loader, Upload, Trash2, CheckCircle2 
} from 'lucide-react';
import AppLayout from '../../components/layout/AppLayout';
import { bookingService } from '../../services/booking.service';
import type { Booking } from '../../services/booking.service';
import { reportService } from '../../services/report.service';
import { useToast } from '../../components/Toast';

export const UploadReport: React.FC = () => {
  const { bookingId } = useParams<{ bookingId: string }>();
  const navigate = useNavigate();
  const toast = useToast();

  const [booking, setBooking] = useState<Booking | null>(null);
  const [loading, setLoading] = useState(true);
  const [uploading, setUploading] = useState(false);

  // File states
  const [selectedFile, setSelectedFile] = useState<File | null>(null);
  const [previewUrl, setPreviewUrl] = useState<string | null>(null);
  const [dragActive, setDragActive] = useState(false);
  const fileInputRef = useRef<HTMLInputElement>(null);

  // Fetch booking details on mount
  useEffect(() => {
    const fetchBookingDetails = async () => {
      if (!bookingId) return;
      setLoading(true);
      try {
        const res = await bookingService.getBookingById(bookingId);
        if (res.success && res.data?.booking) {
          setBooking(res.data.booking);
        } else {
          toast.error('Booking details not found.');
          navigate('/staff/dashboard');
        }
      } catch (err) {
        console.error('Error fetching booking:', err);
        toast.error('Failed to load booking details.');
        navigate('/staff/dashboard');
      } finally {
        setLoading(false);
      }
    };

    fetchBookingDetails();
  }, [bookingId, navigate, toast]);

  // Clean up object URL on unmount
  useEffect(() => {
    return () => {
      if (previewUrl) {
        URL.revokeObjectURL(previewUrl);
      }
    };
  }, [previewUrl]);

  // Drag and drop handlers
  const handleDrag = (e: React.DragEvent) => {
    e.preventDefault();
    e.stopPropagation();
    if (e.type === 'dragenter' || e.type === 'dragover') {
      setDragActive(true);
    } else if (e.type === 'dragleave') {
      setDragActive(false);
    }
  };

  const handleDrop = (e: React.DragEvent) => {
    e.preventDefault();
    e.stopPropagation();
    setDragActive(false);

    if (e.dataTransfer.files && e.dataTransfer.files[0]) {
      handleFile(e.dataTransfer.files[0]);
    }
  };

  const handleFileChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    if (e.target.files && e.target.files[0]) {
      handleFile(e.target.files[0]);
    }
  };

  const handleFile = (file: File) => {
    if (file.type !== 'application/pdf') {
      toast.error('Only PDF documents are supported for clinical reports.');
      return;
    }
    if (file.size > 10 * 1024 * 1024) {
      toast.error('File size exceeds the 10MB limit.');
      return;
    }

    if (previewUrl) {
      URL.revokeObjectURL(previewUrl);
    }

    setSelectedFile(file);
    const url = URL.createObjectURL(file);
    setPreviewUrl(url);
  };

  const clearSelectedFile = () => {
    if (previewUrl) {
      URL.revokeObjectURL(previewUrl);
    }
    setSelectedFile(null);
    setPreviewUrl(null);
    if (fileInputRef.current) {
      fileInputRef.current.value = '';
    }
  };

  const triggerFileInput = () => {
    fileInputRef.current?.click();
  };

  const handleUpload = async () => {
    if (!bookingId || !selectedFile) return;
    setUploading(true);
    try {
      const res = await reportService.uploadReport(bookingId, selectedFile);
      if (res.success) {
        const report = res.data.report;
        if (!report.vectorized || !report.summary) {
          toast.warning(
            `Report uploaded successfully! Note: AI processing could not be fully completed at this time. The patient can retry it from their dashboard.`
          );
        } else {
          toast.success('Report uploaded successfully! Booking status updated to Report Ready.');
        }
        navigate('/staff/dashboard');
      }
    } catch (err: any) {
      console.error('Report upload failed:', err);
      toast.error(err.response?.data?.message || 'Failed to upload report.');
    } finally {
      setUploading(false);
    }
  };

  if (loading) {
    return (
      <AppLayout pageTitle="Upload Clinical Report">
        <div className="min-h-[70vh] flex items-center justify-center">
          <Loader className="animate-spin text-emerald-500" size={36} />
        </div>
      </AppLayout>
    );
  }

  if (!booking) return null;

  return (
    <AppLayout pageTitle="Upload Clinical Report">
      <div className="p-6 max-w-6xl mx-auto space-y-6">
        {/* Back Link & Header */}
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
          <div className="flex items-center gap-3">
            <Link 
              to="/staff/dashboard"
              className="p-2 border border-zinc-800 hover:bg-zinc-850 text-zinc-400 hover:text-zinc-200 rounded-xl transition-all cursor-pointer"
            >
              <ArrowLeft size={16} />
            </Link>
            <div>
              <h1 className="text-xl font-bold text-zinc-100">Upload Clinical Report</h1>
              <p className="text-xs text-zinc-400">Attach and review the patient diagnostic report for Booking #{booking._id.substring(booking._id.length - 6)}</p>
            </div>
          </div>
        </div>

        {/* Two-Column split layout: Left side preview, Right side details & actions */}
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
          {/* Left Column (8 cols): Drag & Drop Zone or Live Preview */}
          <div className="lg:col-span-8 space-y-6 h-[72vh] flex flex-col">
            {!selectedFile ? (
              // Drag & Drop Area
              <div
                onDragEnter={handleDrag}
                onDragOver={handleDrag}
                onDragLeave={handleDrag}
                onDrop={handleDrop}
                onClick={triggerFileInput}
                className={`flex-1 border-2 border-dashed rounded-3xl p-12 text-center flex flex-col items-center justify-center gap-4 cursor-pointer transition-all duration-300 ${
                  dragActive
                    ? 'border-emerald-500 bg-emerald-500/5'
                    : 'border-zinc-800 bg-zinc-900/40 hover:border-zinc-700 hover:bg-zinc-900/60'
                }`}
              >
                <input
                  type="file"
                  ref={fileInputRef}
                  onChange={handleFileChange}
                  className="hidden"
                  accept="application/pdf"
                />
                <div className="p-4 bg-emerald-500/10 text-emerald-400 rounded-2xl border border-emerald-500/20">
                  <Upload size={32} />
                </div>
                <div className="space-y-1 max-w-sm">
                  <p className="text-sm font-bold text-zinc-200">Drag & drop your PDF report here</p>
                  <p className="text-xs text-zinc-500">Only standard laboratory PDF reports are accepted (up to 10MB)</p>
                </div>
                <button className="px-5 py-2.5 bg-zinc-800 hover:bg-zinc-750 text-zinc-200 rounded-xl text-xs font-extrabold shadow-md mt-2 transition-all">
                  Select PDF File
                </button>
              </div>
            ) : (
              // Embedded PDF Iframe Preview
              <div className="flex-1 relative border border-zinc-800 rounded-3xl overflow-hidden bg-zinc-950 flex flex-col group">
                <button
                  onClick={clearSelectedFile}
                  disabled={uploading}
                  className="absolute top-4 right-4 p-2 bg-red-500/10 hover:bg-red-500 text-red-400 hover:text-white rounded-xl transition-all cursor-pointer z-10 disabled:opacity-50"
                  title="Remove PDF"
                >
                  <Trash2 size={16} />
                </button>
                <iframe
                  src={`${previewUrl}#toolbar=0&navpanes=0`}
                  className="w-full h-full border-0"
                  title="Clinical Report Preview"
                />
              </div>
            )}
          </div>

          {/* Right Column (4 cols): Booking Details and Upload Action */}
          <div className="lg:col-span-4 space-y-6 flex flex-col h-[72vh] justify-between">
            <div className="space-y-6">
              {/* Patient and Booking Metadata */}
              <div className="bg-zinc-900 border border-zinc-800/80 p-5 rounded-2xl space-y-4">
                <h3 className="text-xs font-black uppercase tracking-wider text-zinc-400">Booking Details</h3>
                
                <div className="space-y-3.5">
                  <div>
                    <span className="text-[9px] font-bold text-zinc-500 uppercase tracking-wide block">Booking Reference</span>
                    <span className="text-xs font-bold text-zinc-200">#{booking._id}</span>
                  </div>
                  <div>
                    <span className="text-[9px] font-bold text-zinc-500 uppercase tracking-wide block">Scheduled Date</span>
                    <span className="text-xs font-bold text-zinc-200">
                      {booking.homeSampling.scheduledAt ? new Date(booking.homeSampling.scheduledAt).toLocaleString() : 'N/A'}
                    </span>
                  </div>
                  <div>
                    <span className="text-[9px] font-bold text-zinc-500 uppercase tracking-wide block">Included Tests & Packages</span>
                    <div className="flex flex-wrap gap-1.5 mt-1.5">
                      {booking.bundles?.map((b) => (
                        <span key={b.bundleId} className="px-2 py-0.5 text-[10px] font-extrabold uppercase rounded-full bg-blue-500/10 text-blue-400 border border-blue-500/20">
                          {b.name}
                        </span>
                      ))}
                      {booking.tests.map((t) => (
                        <span key={t.testId} className="px-2 py-0.5 text-[10px] font-extrabold uppercase rounded-full bg-emerald-500/10 text-emerald-450 border border-emerald-500/20">
                          {t.name}
                        </span>
                      ))}
                    </div>
                  </div>
                </div>
              </div>

              {/* Selected File Details */}
              {selectedFile && (
                <div className="bg-zinc-900 border border-zinc-800/80 p-5 rounded-2xl space-y-4 animate-scaleIn">
                  <h3 className="text-xs font-black uppercase tracking-wider text-zinc-400">File Metadata</h3>
                  
                  <div className="border border-zinc-850 bg-zinc-950/40 p-4 rounded-xl space-y-3">
                    <div className="truncate">
                      <span className="text-[9px] font-bold text-zinc-500 uppercase tracking-wide block">File Name</span>
                      <span className="text-xs font-bold text-zinc-200 break-all">{selectedFile.name}</span>
                    </div>
                    <div>
                      <span className="text-[9px] font-bold text-zinc-500 uppercase tracking-wide block">File Size</span>
                      <span className="text-xs font-bold text-zinc-200">{(selectedFile.size / (1024 * 1024)).toFixed(2)} MB</span>
                    </div>
                    <div>
                      <span className="text-[9px] font-bold text-zinc-500 uppercase tracking-wide block">Status</span>
                      <span className="text-xs font-bold text-emerald-400 flex items-center gap-1">
                        <CheckCircle2 size={12} />
                        <span>Ready to upload</span>
                      </span>
                    </div>
                  </div>
                </div>
              )}
            </div>

            {/* Upload Button Trigger */}
            <div className="space-y-3">
              <button
                onClick={handleUpload}
                disabled={!selectedFile || uploading}
                className="w-full py-3 bg-emerald-500 hover:bg-emerald-400 disabled:opacity-40 text-black font-extrabold text-xs rounded-xl shadow-lg shadow-emerald-500/10 cursor-pointer transition-all flex items-center justify-center gap-1.5 hover:scale-[1.02] active:scale-98 disabled:pointer-events-none"
              >
                {uploading ? <Loader className="animate-spin" size={14} /> : <FileCheck size={14} />}
                <span>{uploading ? 'Uploading Report...' : 'Confirm & Upload Now'}</span>
              </button>
              <Link
                to="/staff/dashboard"
                className="w-full py-3 border border-zinc-800 hover:bg-zinc-850 text-zinc-400 hover:text-zinc-200 rounded-xl text-xs font-extrabold cursor-pointer transition-all text-center block"
              >
                Back to Dashboard
              </Link>
            </div>
          </div>
        </div>
      </div>
    </AppLayout>
  );
};
