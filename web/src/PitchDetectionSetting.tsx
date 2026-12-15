import { useState } from 'react';
import { loadTunerAlgorithm, saveTunerAlgorithm, TUNER_ALGORITHMS, type TunerAlgorithmId } from './tunerAlgorithm';

/** The three tuner detectors. Settings owns this control; the tuner screen only reads the saved choice. */
export function PitchDetectionChoices({ value, onChange }: { value: TunerAlgorithmId; onChange: (value: TunerAlgorithmId) => void }) {
  return <div className="setting pitch-detection-setting">
    <strong id="pitch-detection-label">Pitch detection</strong>
    <small>Used by the tuner and saved on this device.</small>
    <div role="radiogroup" aria-labelledby="pitch-detection-label">
      {TUNER_ALGORITHMS.map(option => <label key={option.id}>
        <input type="radio" name="pitch-detection" value={option.id} checked={value === option.id} onChange={() => onChange(option.id)} />
        {option.label}
      </label>)}
    </div>
  </div>;
}

export function PitchDetectionSetting() {
  const [algorithm, setAlgorithm] = useState<TunerAlgorithmId>(loadTunerAlgorithm);
  return <PitchDetectionChoices value={algorithm} onChange={next => { saveTunerAlgorithm(next); setAlgorithm(next); }} />;
}
