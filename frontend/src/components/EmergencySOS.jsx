import { useState } from 'react';
import axios from 'axios';

// Build factual ride details text (never invents GPS or extra data)
const buildShareText = (ride) => {
  const lines = [
    'CarpoolConnect — Active Ride Details',
    `Pickup: ${ride.from}`,
    `Destination: ${ride.to}`,
    `Date & Time: ${ride.date} at ${ride.time}`,
    `Ride Status: ${ride.journeyStatus === 'in_progress' ? 'In Progress' : 'Started'}`,
  ];

  if (ride.driver?.name) {
    lines.push(`Driver: ${ride.driver.name}`);
  }
  if (ride.driver?.phone) {
    lines.push(`Driver Phone: ${ride.driver.phone}`);
  }
  lines.push('India Emergency Helpline: 112');

  return lines.join('\n');
};

function EmergencySOS({ booking, ride }) {
  const [isOpen, setIsOpen] = useState(false);
  const [shareMsg, setShareMsg] = useState('');
  const [notifying, setNotifying] = useState(false);
  const [notifySuccess, setNotifySuccess] = useState('');
  const [notifyError, setNotifyError] = useState('');

  const isEligible =
    booking &&
    booking.status === 'accepted' &&
    ride &&
    ride.status !== 'deleting' &&
    (ride.journeyStatus === 'started' || ride.journeyStatus === 'in_progress');

  if (!isEligible) return null;

  const canNativeShare = typeof navigator !== 'undefined' && typeof navigator.share === 'function';
  const shareText = buildShareText(ride);

  const handleCall112 = (e) => {
    const confirmed = window.confirm(
      "This will open your device's phone calling interface to dial 112 (India Emergency Services). Do you want to continue?"
    );
    if (!confirmed) {
      e.preventDefault();
    }
  };

  const handleCopyDetails = async () => {
    setShareMsg('');
    try {
      if (navigator.clipboard && navigator.clipboard.writeText) {
        await navigator.clipboard.writeText(shareText);
      } else {
        const temp = document.createElement('textarea');
        temp.value = shareText;
        document.body.appendChild(temp);
        temp.select();
        document.execCommand('copy');
        document.body.removeChild(temp);
      }
      setShareMsg('Ride details copied to clipboard.');
    } catch {
      setShareMsg('Could not copy automatically. Please copy the details shown below.');
    }
  };

  const handleNativeShare = async () => {
    setShareMsg('');
    try {
      await navigator.share({
        title: 'CarpoolConnect — Active Ride Details',
        text: shareText,
      });
      setShareMsg('Ride details shared.');
    } catch (err) {
      if (err.name !== 'AbortError') {
        await handleCopyDetails();
      }
    }
  };

  const handleNotifyDriver = async () => {
    if (notifying) return;

    const confirmed = window.confirm(
      'Send an emergency assistance notification to your driver?\n\nNote: This only sends an in-app notification to the driver and does NOT contact emergency services.'
    );
    if (!confirmed) return;

    setNotifying(true);
    setNotifySuccess('');
    setNotifyError('');

    try {
      const res = await axios.post(`/api/bookings/${booking._id}/sos`);
      setNotifySuccess(res.data.message || 'Emergency notification sent to driver.');
    } catch (err) {
      setNotifyError(
        err.response?.data?.message || 'Could not notify the driver. Please call 112 if urgent.'
      );
    } finally {
      setNotifying(false);
    }
  };

  return (
    <>
      <button
        type="button"
        onClick={() => {
          setShareMsg('');
          setNotifySuccess('');
          setNotifyError('');
          setIsOpen(true);
        }}
        className="btn-sos"
      >
        <span className="sos-dot" />
        SOS / Emergency Help
      </button>

      {isOpen && (
        <div className="sos-backdrop" onClick={() => setIsOpen(false)}>
          <div className="sos-modal" onClick={(e) => e.stopPropagation()}>
            <div className="sos-header">
              <div>
                <h3>Emergency SOS &amp; Ride Safety</h3>
                <p>
                  {ride.from} → {ride.to} • {ride.date} ({ride.time})
                </p>
              </div>
              <button
                type="button"
                className="sos-close-btn"
                onClick={() => setIsOpen(false)}
                aria-label="Close SOS panel"
              >
                ×
              </button>
            </div>

            <div className="sos-body">
              <div className="sos-section sos-section-urgent">
                <strong>Important:</strong> This website is an assistance tool only and cannot
                track your live location or contact police automatically. If you are in immediate
                danger, call <strong>112</strong> directly.
              </div>

              {/* A. Call Emergency Services */}
              <div className="sos-section">
                <h4>Call Emergency Services</h4>
                <p>
                  India Emergency Helpline: <strong>112</strong>. Clicking below asks for
                  confirmation before opening your phone&apos;s calling interface.
                </p>
                <a
                  href="tel:112"
                  onClick={handleCall112}
                  className="btn-sos"
                  style={{ width: '100%' }}
                >
                  Call 112
                </a>
              </div>

              {/* B. Share Ride Details */}
              <div className="sos-section">
                <h4>Share Ride Details</h4>
                <pre className="sos-details-preview">{shareText}</pre>
                <div className="actions-row">
                  {canNativeShare && (
                    <button
                      type="button"
                      onClick={handleNativeShare}
                      className="btn btn-primary btn-sm"
                    >
                      Share Ride Details
                    </button>
                  )}
                  <button
                    type="button"
                    onClick={handleCopyDetails}
                    className="btn btn-outline btn-sm"
                  >
                    Copy Details
                  </button>
                </div>
                {shareMsg && (
                  <div className="success-msg" style={{ marginTop: '10px', marginBottom: 0 }}>
                    {shareMsg}
                  </div>
                )}
              </div>

              {/* C. Notify Driver */}
              <div className="sos-section">
                <h4>Notify Driver</h4>
                <p>
                  Sends an urgent in-app alert to your driver. Notifying the driver is not a
                  substitute for calling 112.
                </p>
                <button
                  type="button"
                  onClick={handleNotifyDriver}
                  className="btn btn-danger btn-sm"
                  disabled={notifying}
                >
                  {notifying ? 'Sending Alert...' : 'Notify Driver'}
                </button>
                {notifySuccess && (
                  <div className="success-msg" style={{ marginTop: '10px', marginBottom: 0 }}>
                    {notifySuccess}
                  </div>
                )}
                {notifyError && (
                  <div className="error-msg" style={{ marginTop: '10px', marginBottom: 0 }}>
                    {notifyError}
                  </div>
                )}
              </div>

              {/* D. Emergency Information */}
              <div className="sos-section">
                <h4>Safety Reminders</h4>
                <ul className="sos-info-list">
                  <li>National emergency number: 112</li>
                  <li>Keep your phone accessible and charged.</li>
                  <li>Share your ride details with someone you trust.</li>
                </ul>
              </div>
            </div>
          </div>
        </div>
      )}
    </>
  );
}

export default EmergencySOS;
