
import React, { useEffect, useState } from 'react';

interface VisualizerProps {
  isActive: boolean;
  isSpeaking: boolean;
}

const Visualizer: React.FC<VisualizerProps> = ({ isActive, isSpeaking }) => {
  const [bars, setBars] = useState<number[]>(new Array(12).fill(10));

  useEffect(() => {
    let interval: any;
    if (isActive) {
      interval = setInterval(() => {
        setBars(bars.map(() => 
          isSpeaking 
            ? Math.floor(Math.random() * 60) + 20 
            : Math.floor(Math.random() * 15) + 5
        ));
      }, 100);
    } else {
      setBars(new Array(12).fill(4));
    }
    return () => clearInterval(interval);
  }, [isActive, isSpeaking]);

  return (
    <div className="flex items-center justify-center gap-1 h-20 w-full max-w-xs mx-auto">
      {bars.map((height, i) => (
        <div
          key={i}
          className={`w-1.5 rounded-full transition-all duration-150 ${
            isSpeaking ? 'bg-indigo-500' : 'bg-slate-300'
          }`}
          style={{ height: `${height}%` }}
        />
      ))}
    </div>
  );
};

export default Visualizer;
