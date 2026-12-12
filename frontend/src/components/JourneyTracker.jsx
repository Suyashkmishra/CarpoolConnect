const JOURNEY_STAGES = [
  { key: 'upcoming', label: 'Upcoming' },
  { key: 'started', label: 'Started' },
  { key: 'in_progress', label: 'In Progress' },
  { key: 'completed', label: 'Completed' },
];

export const getJourneyStageLabel = (status) => {
  const found = JOURNEY_STAGES.find((s) => s.key === status);
  return found ? found.label : 'Upcoming';
};

// Visual 4-stage journey progress indicator + honest live location/ETA status for authorized viewers
function JourneyTracker({
  journeyStatus = 'upcoming',
  locationTracking = null,
  showLiveInfo = false,
}) {
  const currentStatus = journeyStatus || 'upcoming';
  const currentIndex = Math.max(
    0,
    JOURNEY_STAGES.findIndex((stage) => stage.key === currentStatus)
  );

  const isCompleted = currentStatus === 'completed';
  const isActive = currentStatus === 'started' || currentStatus === 'in_progress';

  return (
    <div className="journey-tracker">
      <div className="journey-header">
        <span className="journey-title">Journey Progress</span>
        <span className={`journey-badge journey-badge-${currentStatus}`}>
          {getJourneyStageLabel(currentStatus)}
        </span>
      </div>

      <div className="journey-steps">
        {JOURNEY_STAGES.map((stage, index) => {
          const isCompletedStage =
            currentStatus === 'completed' ? true : index < currentIndex;
          const isCurrentStage =
            currentStatus !== 'completed' && index === currentIndex;

          const stepClass = isCompletedStage
            ? 'journey-step journey-step-done'
            : isCurrentStage
            ? 'journey-step journey-step-active'
            : 'journey-step journey-step-pending';

          return (
            <div key={stage.key} className={stepClass}>
              <div className="journey-step-bar" />
              <span className="journey-step-dot">
                {isCompletedStage ? '✓' : index + 1}
              </span>
              <span className="journey-step-label">{stage.label}</span>
            </div>
          );
        })}
      </div>

      {showLiveInfo && !isCompleted && locationTracking && (
        <div className="journey-live-meta">
          <span>
            <strong>Live Location:</strong>{' '}
            {locationTracking.isSharing && !locationTracking.isLocationStale
              ? 'Active'
              : locationTracking.permissionState === 'denied'
              ? 'Driver GPS permission unavailable'
              : locationTracking.arrivalPending
              ? 'Arrival verification pending'
              : isActive
              ? 'Not currently sharing'
              : 'Starts around departure'}
          </span>

          {locationTracking.lastUpdatedAt && (
            <span>
              <strong>Updated:</strong>{' '}
              {new Date(locationTracking.lastUpdatedAt).toLocaleTimeString([], {
                hour: '2-digit',
                minute: '2-digit',
              })}
            </span>
          )}

          {isActive &&
            locationTracking.isSharing &&
            !locationTracking.isLocationStale &&
            locationTracking.estimatedArrivalMinutes != null && (
              <span className="journey-eta-pill">
                Est. arrival: ~{locationTracking.estimatedArrivalMinutes} min
                {locationTracking.estimatedArrivalMinutes === 1 ? '' : 's'}
              </span>
            )}
        </div>
      )}
    </div>
  );
}

export default JourneyTracker;
