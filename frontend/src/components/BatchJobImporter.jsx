import React, { useState, useRef, useCallback, useEffect } from 'react';

// ─────────────────────────────────────────────────────────────────────────────
// VipRemota - Batch Job Importer
// Embed this as a section inside AdminDashboard.js
//
// HOW TO USE:
//   1. Name your screenshots: 1.png, 2.png, 3.png ... (any number)
//   2. Create links.txt with one URL per line matching screenshot order:
//      https://company.com/jobs/engineer     ← matches 1.png
//      https://company.com/jobs/designer     ← matches 2.png
//   3. Drag both into the upload zones
//   4. Click "Process All Screenshots"
//   5. Review extracted jobs in the queue below
//   6. Approve good ones, reject bad ones
// ─────────────────────────────────────────────────────────────────────────────

const API = process.env.REACT_APP_API_URL || 'http://localhost:5000';

const getAdminHeaders = () => ({
  Authorization: `Bearer ${localStorage.getItem('vr-admin-token')}`,
});

// Phone camera photos can be 3-8MB+ at full resolution, far more than a
// screenshot needs to stay readable for OCR. Uploading several of those
// together over a slow mobile connection can take long enough for the
// connection to drop mid-upload before the server ever responds, surfacing
// to the admin as a bare "Failed to fetch" with no real error to debug -
// confirmed live (works fine from a laptop with small PNGs, fails from a
// phone with full-res camera images). Downscaling in the browser first
// keeps the text perfectly legible while cutting payload size drastically.
const MAX_DIMENSION = 1600;
const compressImage = (file) => new Promise((resolve) => {
  const img = new Image();
  const url = URL.createObjectURL(file);
  img.onload = () => {
    URL.revokeObjectURL(url);
    const scale = Math.min(1, MAX_DIMENSION / Math.max(img.width, img.height));
    const canvas = document.createElement('canvas');
    canvas.width = Math.round(img.width * scale);
    canvas.height = Math.round(img.height * scale);
    const ctx = canvas.getContext('2d');
    ctx.drawImage(img, 0, 0, canvas.width, canvas.height);
    canvas.toBlob((blob) => {
      if (!blob) return resolve(file); // Fallback: upload original if canvas encoding fails
      resolve(new File([blob], file.name, { type: 'image/jpeg' }));
    }, 'image/jpeg', 0.82);
  };
  img.onerror = () => { URL.revokeObjectURL(url); resolve(file); }; // Fallback: upload original if it's not a decodable image
  img.src = url;
});

export default function BatchJobImporter() {
  // ── Upload state ────────────────────────────────────────────────────────────
  const [screenshots, setScreenshots]   = useState([]);
  const [linksFile, setLinksFile]       = useState(null);
  const [dragOverShots, setDragOverShots] = useState(false);
  const [dragOverLinks, setDragOverLinks] = useState(false);

  // ── Processing state ────────────────────────────────────────────────────────
  const [processing, setProcessing]     = useState(false);
  const [compressing, setCompressing]   = useState(false);
  const [progress, setProgress]         = useState({ done: 0, total: 0 });
  const [processResults, setProcessResults] = useState(null);
  const [expiryDays, setExpiryDays] = useState('');

  // ── Queue state ─────────────────────────────────────────────────────────────
  const [queue, setQueue]               = useState([]);
  const [queueLoading, setQueueLoading] = useState(false);
  const [expandedId, setExpandedId]     = useState(null);
  const [actionLoading, setActionLoading] = useState({});

  const screenshotInputRef = useRef();
  const linksInputRef      = useRef();

  // ── Load queue on mount ─────────────────────────────────────────────────────
  useEffect(() => { loadQueue(); }, []);

  const loadQueue = async () => {
    setQueueLoading(true);
    try {
      const r = await fetch(`${API}/api/admin/batch-import/queue`, {
        headers: getAdminHeaders(),
      });
      const d = await r.json();
      setQueue(d.jobs || []);
    } catch (e) {
      console.error('Failed to load queue:', e);
    } finally {
      setQueueLoading(false);
    }
  };

  // ── Screenshot drop zone ────────────────────────────────────────────────────
  const onDropScreenshots = useCallback((e) => {
    e.preventDefault();
    setDragOverShots(false);
    const files = Array.from(e.dataTransfer.files)
      .filter(f => f.type.startsWith('image/'));
    setScreenshots(prev => {
      const existing = new Set(prev.map(f => f.name));
      const newFiles = files.filter(f => !existing.has(f.name));
      return [...prev, ...newFiles].sort((a, b) => {
        const nA = parseInt(a.name) || 0;
        const nB = parseInt(b.name) || 0;
        return nA - nB;
      });
    });
  }, []);

  // ── Links file drop zone ────────────────────────────────────────────────────
  const onDropLinks = useCallback((e) => {
    e.preventDefault();
    setDragOverLinks(false);
    const file = Array.from(e.dataTransfer.files)
      .find(f => f.name.toLowerCase().endsWith('.txt'));
    if (file) setLinksFile(file);
  }, []);

  // ── Process all ────────────────────────────────────────────────────────────
  // The upload request itself only needs to last as long as validating the
  // files and starting the batch - the actual AI extraction (35s between
  // each screenshot, plus each Gemini call's own time, so several minutes
  // on a multi-screenshot batch) now runs in the background on the server,
  // and this just polls for progress every few seconds. This is the real
  // fix for a problem confirmed live more than once: holding one HTTP
  // request open for the whole multi-minute batch meant the response
  // occasionally arrived garbled/non-JSON by the time it reached the
  // browser, even though the backend had already finished successfully -
  // there's no longer a long-held response for anything to garble.
  const pollRef = useRef(null);
  const pollFailCountRef = useRef(0);

  const pollBatchStatus = (batchId) => {
    if (pollRef.current) clearInterval(pollRef.current);
    pollFailCountRef.current = 0;
    pollRef.current = setInterval(async () => {
      try {
        const r = await fetch(`${API}/api/admin/batch-import/${batchId}/status`, {
          headers: getAdminHeaders(),
        });
        if (!r.ok) throw new Error('Status check failed');
        const data = await r.json();

        setProgress({ done: data.done, total: data.total });

        if (data.status === 'complete') {
          clearInterval(pollRef.current);
          pollRef.current = null;
          setProcessResults(data);
          setProcessing(false);
          await loadQueue();
        }
      } catch (e) {
        // A single missed poll (a brief network blip) isn't fatal - the
        // interval just tries again in a few seconds. Only give up after
        // several consecutive failures, so a genuinely dead connection
        // doesn't poll forever with no feedback to the admin.
        pollFailCountRef.current += 1;
        if (pollFailCountRef.current >= 5) {
          clearInterval(pollRef.current);
          pollRef.current = null;
          setProcessing(false);
          alert("Lost connection while checking progress. The batch may still be running on the server - check Job Listings or Manual Jobs in a few minutes, or reload this page to check again.");
        }
      }
    }, 4000);
  };

  useEffect(() => () => { if (pollRef.current) clearInterval(pollRef.current); }, []);

  const handleProcess = async () => {
    if (screenshots.length === 0) return alert('Add screenshots first');
    if (!linksFile) return alert('Add links.txt file first');

    setProcessing(true);
    setProcessResults(null);
    setProgress({ done: 0, total: screenshots.length });

    try {
      setCompressing(true);
      const compressed = await Promise.all(screenshots.map(compressImage));
      setCompressing(false);

      const form = new FormData();
      compressed.forEach(f => form.append('files', f, f.name));
      form.append('files', linksFile, linksFile.name);
      if (expiryDays) form.append('expiryDays', expiryDays);

      const r = await fetch(`${API}/api/admin/batch-import`, {
        method: 'POST',
        headers: getAdminHeaders(),
        body: form,
      });

      const data = await r.json();
      if (!r.ok) throw new Error(data.error || 'Upload failed');

      pollBatchStatus(data.batchId);

    } catch (err) {
      alert('Error: ' + err.message);
      setProcessing(false);
    }
  };

  // ── Approve single ──────────────────────────────────────────────────────────
  const handleApprove = async (id) => {
    setActionLoading(prev => ({ ...prev, [id]: 'approving' }));
    try {
      await fetch(`${API}/api/admin/batch-import/${id}/approve`, {
        method: 'PUT',
        headers: getAdminHeaders(),
      });
      setQueue(prev => prev.filter(j => j.id !== id));
    } catch (e) {
      alert('Failed to approve: ' + e.message);
    } finally {
      setActionLoading(prev => ({ ...prev, [id]: null }));
    }
  };

  // ── Reject single ───────────────────────────────────────────────────────────
  const handleReject = async (id) => {
    if (!window.confirm('Delete this job permanently?')) return;
    setActionLoading(prev => ({ ...prev, [id]: 'rejecting' }));
    try {
      await fetch(`${API}/api/admin/batch-import/${id}/reject`, {
        method: 'PUT',
        headers: getAdminHeaders(),
      });
      setQueue(prev => prev.filter(j => j.id !== id));
    } catch (e) {
      alert('Failed to reject: ' + e.message);
    } finally {
      setActionLoading(prev => ({ ...prev, [id]: null }));
    }
  };

  // ── Approve all ─────────────────────────────────────────────────────────────
  const handleApproveAll = async () => {
    if (!window.confirm(`Approve all ${queue.length} jobs and make them live?`)) return;
    try {
      await fetch(`${API}/api/admin/batch-import/approve-all`, {
        method: 'PUT',
        headers: getAdminHeaders(),
      });
      setQueue([]);
      alert('All jobs approved and live!');
    } catch (e) {
      alert('Failed: ' + e.message);
    }
  };

  // ── Format description with bold headers ────────────────────────────────────
  const formatDescription = (text = '') => {
    if (!text) return null;
    return text.split('\n').map((line, i) => {
      if (!line.trim()) return <br key={i} />;
      const parts = line.split(/(\*\*[^*]+\*\*)/g);
      const hasBold = parts.some(p => p.startsWith('**') && p.endsWith('**'));
      return (
        <span key={i} style={{ display: 'block', marginTop: hasBold ? '10px' : 0 }}>
          {parts.map((part, j) => {
            if (part.startsWith('**') && part.endsWith('**')) {
              return (
                <strong key={j} style={{ fontWeight: 700, fontSize: '13px', color: '#1a202c', display: 'block', marginBottom: '3px' }}>
                  {part.slice(2, -2)}
                </strong>
              );
            }
            return part ? <span key={j}>{part}</span> : null;
          })}
        </span>
      );
    });
  };

  // ── Render ──────────────────────────────────────────────────────────────────
  return (
    <div style={{ fontFamily: 'inherit' }}>

      {/* ── UPLOAD SECTION ── */}
      <div style={{
        background: '#fff',
        border: '1px solid #e2e8f0',
        borderRadius: 12,
        padding: 24,
        marginBottom: 24,
      }}>
        <h3 style={{ margin: '0 0 6px', fontSize: 18, color: '#1a202c' }}>
          📸 Batch Job Import
        </h3>
        <p style={{ margin: '0 0 20px', color: '#718096', fontSize: 14 }}>
          Name your screenshots <strong>1.png, 2.png, 3.png...</strong> and create a
          <strong> links.txt</strong> with one URL per line matching each screenshot.
        </p>

        <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 16, marginBottom: 20 }}>

          {/* Screenshots drop zone */}
          <div
            onDragOver={e => { e.preventDefault(); setDragOverShots(true); }}
            onDragLeave={() => setDragOverShots(false)}
            onDrop={onDropScreenshots}
            onClick={() => screenshotInputRef.current?.click()}
            style={{
              border: `2px dashed ${dragOverShots ? '#4299e1' : '#cbd5e0'}`,
              borderRadius: 10,
              padding: 24,
              textAlign: 'center',
              cursor: 'pointer',
              background: dragOverShots ? '#ebf8ff' : '#f7fafc',
              transition: 'all 0.2s',
            }}
          >
            <div style={{ fontSize: 32, marginBottom: 8 }}>🖼️</div>
            <div style={{ fontWeight: 600, color: '#2d3748', marginBottom: 4 }}>
              Drop Screenshots Here
            </div>
            <div style={{ fontSize: 13, color: '#718096' }}>
              PNG, JPG, WEBP • Any quantity
            </div>
            {screenshots.length > 0 && (
              <div style={{
                marginTop: 12,
                background: '#c6f6d5',
                borderRadius: 6,
                padding: '6px 12px',
                color: '#276749',
                fontWeight: 600,
                fontSize: 14,
              }}>
                ✓ {screenshots.length} screenshots loaded
              </div>
            )}
            <input
              ref={screenshotInputRef}
              type="file"
              multiple
              accept="image/*"
              style={{ display: 'none' }}
              onChange={e => {
                const files = Array.from(e.target.files)
                  .filter(f => f.type.startsWith('image/'));
                setScreenshots(prev => {
                  const existing = new Set(prev.map(f => f.name));
                  const newFiles = files.filter(f => !existing.has(f.name));
                  return [...prev, ...newFiles].sort((a, b) => {
                    const nA = parseInt(a.name) || 0;
                    const nB = parseInt(b.name) || 0;
                    return nA - nB;
                  });
                });
              }}
            />
          </div>

          {/* Links.txt drop zone */}
          <div
            onDragOver={e => { e.preventDefault(); setDragOverLinks(true); }}
            onDragLeave={() => setDragOverLinks(false)}
            onDrop={onDropLinks}
            onClick={() => linksInputRef.current?.click()}
            style={{
              border: `2px dashed ${dragOverLinks ? '#4299e1' : '#cbd5e0'}`,
              borderRadius: 10,
              padding: 24,
              textAlign: 'center',
              cursor: 'pointer',
              background: dragOverLinks ? '#ebf8ff' : '#f7fafc',
              transition: 'all 0.2s',
            }}
          >
            <div style={{ fontSize: 32, marginBottom: 8 }}>📄</div>
            <div style={{ fontWeight: 600, color: '#2d3748', marginBottom: 4 }}>
              Drop links.txt Here
            </div>
            <div style={{ fontSize: 13, color: '#718096' }}>
              One URL per line, matching screenshot order
            </div>
            {linksFile && (
              <div style={{
                marginTop: 12,
                background: '#c6f6d5',
                borderRadius: 6,
                padding: '6px 12px',
                color: '#276749',
                fontWeight: 600,
                fontSize: 14,
              }}>
                ✓ {linksFile.name} loaded
              </div>
            )}
            <input
              ref={linksInputRef}
              type="file"
              accept=".txt"
              style={{ display: 'none' }}
              onChange={e => {
                const file = e.target.files?.[0];
                if (file) setLinksFile(file);
              }}
            />
          </div>
        </div>

        {/* Screenshot list preview */}
        {screenshots.length > 0 && (
          <div style={{
            background: '#f7fafc',
            borderRadius: 8,
            padding: 12,
            marginBottom: 16,
            maxHeight: 120,
            overflowY: 'auto',
          }}>
            {screenshots.map((f, i) => (
              <div key={f.name} style={{
                display: 'flex',
                alignItems: 'center',
                gap: 8,
                padding: '3px 0',
                fontSize: 13,
                color: '#4a5568',
              }}>
                <span style={{ color: '#a0aec0', minWidth: 24 }}>{i + 1}.</span>
                <span>{f.name}</span>
                <span style={{ color: '#a0aec0', marginLeft: 'auto' }}>
                  {(f.size / 1024).toFixed(0)}KB
                </span>
                <button
                  onClick={(e) => {
                    e.stopPropagation();
                    setScreenshots(prev => prev.filter(s => s.name !== f.name));
                  }}
                  style={{
                    background: 'none',
                    border: 'none',
                    color: '#e53e3e',
                    cursor: 'pointer',
                    fontSize: 14,
                    padding: '0 4px',
                  }}
                >×</button>
              </div>
            ))}
          </div>
        )}

        {/* Auto-archive duration - optional, applies to every job in this batch */}
        <div style={{ marginBottom: 16 }}>
          <label style={{ display: 'block', fontSize: 13, fontWeight: 600, color: '#4a5568', marginBottom: 6 }}>
            Auto-archive after (days), optional
          </label>
          <input
            type="number"
            min={1}
            value={expiryDays}
            onChange={e => setExpiryDays(e.target.value)}
            placeholder="Leave blank to never auto-archive"
            style={{
              width: 260, padding: '9px 12px', borderRadius: 8,
              border: '1px solid #cbd5e0', fontSize: 13, fontFamily: 'inherit',
            }}
          />
          <p style={{ fontSize: 11, color: '#718096', marginTop: 4 }}>
            Every job in this batch will automatically move to Archived/Expired this many days after import, and stop showing to users. Leave blank for jobs with no fixed end date - the link checker will still catch it if the apply link itself goes dead.
          </p>
        </div>

        {/* Mismatch warning */}
        {screenshots.length > 0 && linksFile && (
          <div style={{
            padding: '10px 14px',
            borderRadius: 8,
            marginBottom: 16,
            background: '#fffbeb',
            border: '1px solid #f6e05e',
            fontSize: 13,
            color: '#744210',
          }}>
            ⚠️ Make sure links.txt has exactly <strong>{screenshots.length} URLs</strong>, one per line matching each screenshot
          </div>
        )}

        {/* Progress bar */}
        {processing && (
          <div style={{ marginBottom: 16 }}>
            <div style={{
              display: 'flex',
              justifyContent: 'space-between',
              fontSize: 13,
              color: '#4a5568',
              marginBottom: 6,
            }}>
              <span>Processing screenshots with Gemini Vision...</span>
              <span>{progress.done}/{progress.total}</span>
            </div>
            <div style={{ background: '#e2e8f0', borderRadius: 99, height: 8 }}>
              <div style={{
                background: '#4299e1',
                borderRadius: 99,
                height: 8,
                width: progress.total > 0
                  ? `${(progress.done / progress.total) * 100}%`
                  : '5%',
                transition: 'width 0.3s',
              }} />
            </div>
          </div>
        )}

        {/* Process results summary */}
        {processResults && (
          <div style={{
            padding: '12px 16px',
            borderRadius: 8,
            marginBottom: 16,
            background: processResults.failed === 0 ? '#f0fff4' : '#fff5f5',
            border: `1px solid ${processResults.failed === 0 ? '#9ae6b4' : '#feb2b2'}`,
            fontSize: 14,
          }}>
            <strong>Results:</strong> {processResults.successful} new job{processResults.successful === 1 ? '' : 's'} added
            {/* A URL already in the database is a normal, expected outcome
                (re-uploading the same posting) - not a failure. Previously
                this whole summary only reported successful/failed, so a
                batch that was ENTIRELY duplicates silently showed "0
                extracted successfully" with no explanation, reading as if
                nothing happened or something broke. */}
            {processResults.duplicates > 0 && `, ${processResults.duplicates} already existed (skipped)`}
            {processResults.failed > 0 && `, ${processResults.failed} failed`}
            {processResults.errors?.length > 0 && (
              <div style={{ marginTop: 8, fontSize: 12, color: '#e53e3e' }}>
                {processResults.errors.map((e, i) => (
                  <div key={i}>• {e.file}: {e.error}</div>
                ))}
              </div>
            )}
          </div>
        )}

        {/* Action buttons */}
        <div style={{ display: 'flex', gap: 12 }}>
          <button
            onClick={handleProcess}
            disabled={processing || screenshots.length === 0 || !linksFile}
            style={{
              padding: '10px 24px',
              background: processing || screenshots.length === 0 || !linksFile
                ? '#a0aec0' : '#4299e1',
              color: '#fff',
              border: 'none',
              borderRadius: 8,
              fontWeight: 600,
              cursor: processing || screenshots.length === 0 || !linksFile
                ? 'not-allowed' : 'pointer',
              fontSize: 14,
            }}
          >
            {compressing
              ? `🗜️ Compressing ${screenshots.length} screenshots...`
              : processing
              ? `⏳ Processing ${screenshots.length} screenshots...`
              : `🚀 Process ${screenshots.length > 0 ? screenshots.length : ''} Screenshots`}
          </button>

          {(screenshots.length > 0 || linksFile) && !processing && (
            <button
              onClick={() => { setScreenshots([]); setLinksFile(null); setProcessResults(null); }}
              style={{
                padding: '10px 16px',
                background: 'none',
                color: '#718096',
                border: '1px solid #cbd5e0',
                borderRadius: 8,
                cursor: 'pointer',
                fontSize: 14,
              }}
            >
              Clear All
            </button>
          )}
        </div>
      </div>

      {/* ── REVIEW QUEUE ── */}
      <div style={{
        background: '#fff',
        border: '1px solid #e2e8f0',
        borderRadius: 12,
        padding: 24,
      }}>
        <div style={{
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'space-between',
          marginBottom: 20,
        }}>
          <div>
            <h3 style={{ margin: 0, fontSize: 18, color: '#1a202c' }}>
              📋 Review Queue
            </h3>
            <p style={{ margin: '4px 0 0', color: '#718096', fontSize: 13 }}>
              {queue.length} job{queue.length !== 1 ? 's' : ''} awaiting review
            </p>
          </div>
          <div style={{ display: 'flex', gap: 10 }}>
            <button
              onClick={loadQueue}
              style={{
                padding: '8px 16px',
                background: 'none',
                border: '1px solid #cbd5e0',
                borderRadius: 8,
                cursor: 'pointer',
                fontSize: 13,
                color: '#4a5568',
              }}
            >
              🔄 Refresh
            </button>
            {queue.length > 0 && (
              <button
                onClick={handleApproveAll}
                style={{
                  padding: '8px 16px',
                  background: '#48bb78',
                  color: '#fff',
                  border: 'none',
                  borderRadius: 8,
                  cursor: 'pointer',
                  fontWeight: 600,
                  fontSize: 13,
                }}
              >
                ✅ Approve All ({queue.length})
              </button>
            )}
          </div>
        </div>

        {queueLoading ? (
          <div style={{ textAlign: 'center', padding: 40, color: '#718096' }}>
            Loading queue...
          </div>
        ) : queue.length === 0 ? (
          <div style={{
            textAlign: 'center',
            padding: 40,
            color: '#a0aec0',
            background: '#f7fafc',
            borderRadius: 10,
          }}>
            <div style={{ fontSize: 40, marginBottom: 12 }}>📭</div>
            <div style={{ fontWeight: 600 }}>Queue is empty</div>
            <div style={{ fontSize: 13, marginTop: 4 }}>
              Process screenshots above to add jobs for review
            </div>
          </div>
        ) : (
          <div style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
            {queue.map(job => (
              <div key={job.id} style={{
                border: '1px solid #e2e8f0',
                borderRadius: 10,
                overflow: 'hidden',
              }}>
                {/* Job header */}
                <div style={{
                  display: 'flex',
                  alignItems: 'center',
                  gap: 12,
                  padding: '14px 16px',
                  background: '#f7fafc',
                }}>
                  <div style={{ flex: 1 }}>
                    <div style={{
                      fontWeight: 700,
                      color: '#1a202c',
                      fontSize: 15,
                      marginBottom: 4,
                    }}>
                      {job.title}
                    </div>
                    <div style={{
                      display: 'flex',
                      gap: 12,
                      fontSize: 13,
                      color: '#718096',
                      flexWrap: 'wrap',
                    }}>
                      <span>🏢 {job.company}</span>
                      <span>📂 {job.category}</span>
                      <span>🌍 {job.country}</span>
                      <span style={{
                        background: job.status === 'draft' ? '#bee3f8' : '#fefcbf',
                        color: job.status === 'draft' ? '#2b6cb0' : '#744210',
                        padding: '1px 8px',
                        borderRadius: 99,
                        fontSize: 12,
                        fontWeight: 600,
                      }}>
                        {job.status}
                      </span>
                    </div>
                  </div>

                  {/* Action buttons */}
                  <div style={{ display: 'flex', gap: 8, flexShrink: 0 }}>
                    <a
                      href={job.apply_link}
                      target="_blank"
                      rel="noreferrer"
                      style={{
                        padding: '7px 14px',
                        background: '#ebf8ff',
                        color: '#2b6cb0',
                        border: '1px solid #bee3f8',
                        borderRadius: 7,
                        fontSize: 13,
                        fontWeight: 600,
                        textDecoration: 'none',
                        cursor: 'pointer',
                      }}
                    >
                      🔗 View Source
                    </a>
                    <button
                      onClick={() => setExpandedId(expandedId === job.id ? null : job.id)}
                      style={{
                        padding: '7px 14px',
                        background: '#f7fafc',
                        color: '#4a5568',
                        border: '1px solid #e2e8f0',
                        borderRadius: 7,
                        fontSize: 13,
                        fontWeight: 600,
                        cursor: 'pointer',
                      }}
                    >
                      {expandedId === job.id ? '▲ Hide' : '▼ Preview'}
                    </button>
                    <button
                      onClick={() => handleApprove(job.id)}
                      disabled={actionLoading[job.id] === 'approving'}
                      style={{
                        padding: '7px 14px',
                        background: '#48bb78',
                        color: '#fff',
                        border: 'none',
                        borderRadius: 7,
                        fontSize: 13,
                        fontWeight: 600,
                        cursor: actionLoading[job.id] ? 'wait' : 'pointer',
                        opacity: actionLoading[job.id] ? 0.7 : 1,
                      }}
                    >
                      {actionLoading[job.id] === 'approving' ? '...' : '✅ Approve'}
                    </button>
                    <button
                      onClick={() => handleReject(job.id)}
                      disabled={actionLoading[job.id] === 'rejecting'}
                      style={{
                        padding: '7px 14px',
                        background: '#fff5f5',
                        color: '#e53e3e',
                        border: '1px solid #feb2b2',
                        borderRadius: 7,
                        fontSize: 13,
                        fontWeight: 600,
                        cursor: actionLoading[job.id] ? 'wait' : 'pointer',
                        opacity: actionLoading[job.id] ? 0.7 : 1,
                      }}
                    >
                      {actionLoading[job.id] === 'rejecting' ? '...' : '❌ Reject'}
                    </button>
                  </div>
                </div>

                {/* Expanded description */}
                {expandedId === job.id && (
                  <div style={{
                    padding: '16px 20px',
                    borderTop: '1px solid #e2e8f0',
                    background: '#fff',
                    fontSize: 14,
                    lineHeight: 1.7,
                    color: '#2d3748',
                    maxHeight: 400,
                    overflowY: 'auto',
                  }}>
                    {formatDescription(job.description)}
                  </div>
                )}
              </div>
            ))}
          </div>
        )}
      </div>
    </div>
  );
}
