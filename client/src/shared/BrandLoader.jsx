import { useState } from 'react';
import RunnerLoading from './RunnerLoading.jsx';
import './brand-loader.css';

export default function BrandLoader({ animated = true, status = 'CrewFit을 불러오는 중', children }) {
  // Match animation phase across startup/profile remounts without delaying data.
  const [phase] = useState(() => typeof performance === 'undefined' ? 0 : performance.now());
  return <main className="brand-loader" aria-label="CrewFit">
    <div className="brand-loader-stage">
      <div className="brand-loader-lockup">
        <RunnerLoading animated={animated} phase={phase}/>
        <div className="brand-loader-identity">
        <svg className="brand-loader-mark" viewBox="0 0 240 240" fill="none" color="#1E2229" aria-hidden="true" focusable="false">
          {/* Exact paths and colors from public/crewfit-mark.svg. */}
          <path d="M168 62.9996C135 29.9996 81.0001 34.4996 51.0001 73.4996C24.0001 109.5 33.0001 162 70.5001 190.5C94.5001 210 126 213 156 198" stroke="#FF4F0F" strokeWidth="31.3043" strokeLinecap="round"/>
          <g>
            <path d="M148.5 56.9997C159.27 56.9997 168 48.2693 168 37.4997C168 26.7302 159.27 17.9997 148.5 17.9997C137.73 17.9997 129 26.7302 129 37.4997C129 48.2693 137.73 56.9997 148.5 56.9997Z" fill="currentColor"/>
            <path d="M117 64.5003H208.5V100.5H157.5L151.5 123H192V157.5H142.5L126 214.5H85.5001L117 64.5003Z" fill="currentColor"/>
          </g>
        </svg>
        <span className="brand-loader-word" translate="no">CREWFIT</span>
        </div>
        <p className="brand-loader-tagline">오늘도 해보자!</p>
      </div>
    </div>
    {animated && <p className="sr-only" role="status">{status}</p>}
    <div className="brand-loader-footer">{children}</div>
  </main>;
}
