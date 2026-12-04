import './runner-loading.css';

function Arm({ back = false }) {
  return <g className={`loading-runner-upper${back ? ' is-back' : ''}`}>
    <rect x="60" y="38" width="8" height="20" rx="4" className="runner-skin"/>
    <rect x="59" y="36" width="10" height="10" rx="4" className="runner-shirt"/>
    <g className={`loading-runner-fore${back ? ' is-back' : ''}`}>
      <rect x="60.5" y="54" width="7" height="17" rx="3.5" className="runner-skin"/>
      <circle cx="64" cy="71" r="4" className="runner-skin"/>
    </g>
  </g>;
}

function Leg({ back = false }) {
  return <g className={`loading-runner-thigh${back ? ' is-back' : ''}`}>
    <rect x="52.5" y="66" width="11" height="30" rx="5.5" className="runner-skin"/>
    <rect x="52" y="63" width="12" height="14" rx="4" className="runner-ink"/>
    <g className={`loading-runner-shin${back ? ' is-back' : ''}`}>
      <rect x="53.5" y="92" width="9" height="27" rx="4.5" className="runner-skin"/>
      <path d="M53 116H61L66 118Q71 118 71 121V123H53Z" className="runner-ink"/>
      <path d="M53 121H71V123H53Z" fill="#F4F5F7"/>
    </g>
  </g>;
}

export default function RunnerLoading({ animated = true, phase = 0 }) {
  return <svg className="loading-runner" data-animated={animated} viewBox="0 0 120 132" aria-hidden="true" focusable="false"
    style={{ '--runner-phase': `${-(phase % 800)}ms`, '--runner-bounce-phase': `${-(phase % 400)}ms` }}>
    <ellipse className="loading-runner-shadow" cx="58" cy="126" rx="20" ry="2.5" fill="#1E2229" opacity=".1"/>
    <g className="loading-runner-body">
      <Arm back/>
      <Leg back/>
      <rect x="49" y="62" width="21" height="10" rx="3" fill="#1E2229"/>
      <path d="M50 66L53 44Q55 36 64 35L70 36Q75 39 73 46L68 67Z" fill="#FF4F0F"/>
      <rect x="64" y="30" width="6" height="8" rx="2" fill="#E9AD86"/>
      <path d="M79 25L82 28L78 30Q76 35 70 34A9 9 0 1 1 79 25Z" fill="#E9AD86"/>
      <path d="M61 24A9 9 0 0 1 78 21L70 22Q64 22 61 27Z" fill="#1E2229"/>
      <Leg/>
      <Arm/>
    </g>
  </svg>;
}
