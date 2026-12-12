import { useState } from 'react';
import axios from 'axios';

const CATEGORY_OPTIONS = [
  { value: 'reckless_driving', label: 'Unsafe Driving' },
  { value: 'harassment', label: 'Harassment / Inappropriate Behaviour' },
  { value: 'misleading_ride', label: 'Fake or Misleading Ride Details' },
  { value: 'no_show', label: 'No Show / Cancellation Issue' },
  { value: 'suspicious_behaviour', label: 'Suspicious Behaviour' },
  { value: 'safety_concern', label: 'Safety Concern' },
  { value: 'overcharging', label: 'Overcharging' },
  { value: 'other', label: 'Other Issue' },
];

// Reusable modal for students to report a ride or another user
function ReportModal({
  targetType,
  targetId,
  targetLabel,
  relatedRideId = null,
  relatedBookingId = null,
  onSubmitted = null,
  onClose,
}) {
  const [category, setCategory] = useState('reckless_driving');
  const [description, setDescription] = useState('');
  const [evidenceReference, setEvidenceReference] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState('');
  const [submittedReport, setSubmittedReport] = useState(null);

  const handleSubmit = async (e) => {
    e.preventDefault();
    setError('');

    const trimmed = description.trim();
    if (trimmed.length < 10) {
      setError('Please describe the issue in at least 10 characters.');
      return;
    }

    setSubmitting(true);
    try {
      const res = await axios.post('/api/reports', {
        targetType,
        targetId,
        category,
        description: trimmed,
        relatedRideId: relatedRideId || undefined,
        relatedBookingId: relatedBookingId || undefined,
        evidenceReference: evidenceReference.trim() || undefined,
      });
      setSubmittedReport(res.data.report);
      if (typeof onSubmitted === 'function') {
        onSubmitted(res.data.report);
      }
    } catch (err) {
      setError(err.response?.data?.message || 'Failed to submit report.');
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="modal-backdrop" onClick={onClose}>
      <div className="modal-card" onClick={(e) => e.stopPropagation()}>
        <div className="modal-header">
          <div>
            <h3>Report {targetType === 'ride' ? 'Ride' : 'User'}</h3>
            <p className="muted" style={{ fontSize: '13px', marginTop: '2px' }}>
              {targetLabel}
            </p>
          </div>
          <button type="button" className="modal-close-btn" onClick={onClose} aria-label="Close">
            ×
          </button>
        </div>

        <div className="modal-body">
          {submittedReport ? (
            <div>
              <div className="success-msg">
                <strong>Report submitted.</strong> Our campus administrators will review your report.
              </div>
              <div className="card-subtle" style={{ fontSize: '13px', marginBottom: '14px' }}>
                <p><strong>Category:</strong> {submittedReport.category.replace(/_/g, ' ')}</p>
                <p style={{ marginTop: '4px' }}>
                  <strong>Submitted:</strong>{' '}
                  {new Date(submittedReport.createdAt).toLocaleString()}
                </p>
                <p style={{ marginTop: '4px' }}>
                  <strong>Status:</strong> {submittedReport.status}
                </p>
              </div>
              <button type="button" onClick={onClose} className="btn btn-primary btn-sm">
                Done
              </button>
            </div>
          ) : (
            <form onSubmit={handleSubmit}>
              {error && <div className="error-msg">{error}</div>}

              <div className="form-group">
                <label htmlFor="report-category">Report Category</label>
                <select
                  id="report-category"
                  value={category}
                  onChange={(e) => setCategory(e.target.value)}
                >
                  {CATEGORY_OPTIONS.map((opt) => (
                    <option key={opt.value} value={opt.value}>
                      {opt.label}
                    </option>
                  ))}
                </select>
              </div>

              <div className="form-group">
                <label htmlFor="report-description">Details (min 10 characters)</label>
                <textarea
                  id="report-description"
                  rows={4}
                  maxLength={1000}
                  value={description}
                  onChange={(e) => setDescription(e.target.value)}
                  placeholder="Describe what happened clearly so an administrator can review it..."
                  required
                />
                <span className="form-hint">{description.trim().length} / 1000 characters</span>
              </div>

              <div className="form-group">
                <label htmlFor="report-evidence">
                  Supporting Reference / Evidence Note (optional)
                </label>
                <input
                  id="report-evidence"
                  type="text"
                  maxLength={500}
                  value={evidenceReference}
                  onChange={(e) => setEvidenceReference(e.target.value)}
                  placeholder="Optional link, vehicle plate, message time, or context reference"
                />
                <span className="form-hint">
                  Optional text reference (file upload is not enabled in this version).
                </span>
              </div>

              <div className="actions-row" style={{ justifyContent: 'flex-end' }}>
                <button type="button" onClick={onClose} className="btn btn-outline btn-sm">
                  Cancel
                </button>
                <button type="submit" className="btn btn-primary btn-sm" disabled={submitting}>
                  {submitting ? 'Submitting...' : 'Submit Report'}
                </button>
              </div>
            </form>
          )}
        </div>
      </div>
    </div>
  );
}

export default ReportModal;
