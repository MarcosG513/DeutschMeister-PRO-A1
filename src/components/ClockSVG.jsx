const ClockSVG = ({ time, isQuestion = false }) => {
  if (!time && !isQuestion) return null;

  const [hoursStr = '0', minutesStr = '0'] = (time || '').split(':');
  const hours = parseInt(hoursStr, 10) || 0;
  const minutes = parseInt(minutesStr, 10) || 0;

  const minuteDeg = minutes * 6;
  const hourDeg = ((hours % 12) * 30) + (minutes * 0.5);

  // Marcas exteriores contenidas en r=39.5..43.5 para dejar separación limpia respecto a 12/3/6/9 (r=31)
  const markers = Array.from({ length: 12 }, (_, i) => {
    const angle = i * 30;
    const isMajor = i % 3 === 0;
    const y2 = isMajor ? 10.5 : 9;
    return (
      <line
        key={i}
        x1="50"
        y1="6.5"
        x2="50"
        y2={y2}
        transform={`rotate(${angle} 50 50)`}
        stroke={isMajor ? "#475569" : "#94a3b8"}
        strokeWidth={isMajor ? "1.5" : "0.85"}
        strokeLinecap="round"
      />
    );
  });

  const showQuestion = Boolean(isQuestion || !time);

  return (
    <div className="flex flex-col items-center justify-center p-2">
      <svg
        viewBox="0 0 100 100"
        role="img"
        aria-label={showQuestion ? 'Reloj sin hora específica' : `Reloj analógico mostrando las ${time}`}
        className="w-24 h-24 drop-shadow-sm select-none"
      >
        <circle cx="50" cy="50" r="45" fill="#f8fafc" stroke="#cbd5e1" strokeWidth="2.25" />

        {markers}

        <text x="50" y="19" textAnchor="middle" dominantBaseline="central" fontSize="7.5" fontWeight="700" fill="#475569" fontFamily="sans-serif">12</text>
        <text x="81" y="50" textAnchor="middle" dominantBaseline="central" fontSize="7.5" fontWeight="700" fill="#475569" fontFamily="sans-serif">3</text>
        <text x="50" y="81" textAnchor="middle" dominantBaseline="central" fontSize="7.5" fontWeight="700" fill="#475569" fontFamily="sans-serif">6</text>
        <text x="19" y="50" textAnchor="middle" dominantBaseline="central" fontSize="7.5" fontWeight="700" fill="#475569" fontFamily="sans-serif">9</text>

        {showQuestion ? (
          <g>
            <circle cx="50" cy="50" r="15" fill="#eff6ff" stroke="#bfdbfe" strokeWidth="1.25" />
            <text x="50" y="50.5" textAnchor="middle" dominantBaseline="central" fontSize="19" fontWeight="800" fill="#2563eb" fontFamily="sans-serif">?</text>
          </g>
        ) : (
          <g>
            <line
              x1="50"
              y1="50"
              x2="50"
              y2="30"
              transform={`rotate(${hourDeg} 50 50)`}
              stroke="#1e293b"
              strokeWidth="2.8"
              strokeLinecap="round"
            />
            <line
              x1="50"
              y1="50"
              x2="50"
              y2="23"
              transform={`rotate(${minuteDeg} 50 50)`}
              stroke="#3b82f6"
              strokeWidth="1.8"
              strokeLinecap="round"
            />
            <circle cx="50" cy="50" r="2.5" fill="#ef4444" />
            <circle cx="50" cy="50" r="1" fill="#ffffff" />
          </g>
        )}
      </svg>
      {!showQuestion && (
        <span className="mt-2 text-xs font-mono bg-slate-100 text-slate-600 px-2 py-0.5 rounded-full border border-slate-200">
          {time}
        </span>
      )}
    </div>
  );
};

export default ClockSVG;
