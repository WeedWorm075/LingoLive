
import React from 'react';
import { Languages, Info } from 'lucide-react';

const Header: React.FC = () => {
  return (
    <header className="bg-white border-b border-slate-200 sticky top-0 z-50">
      <div className="max-w-5xl mx-auto px-4 sm:px-6 h-16 flex items-center justify-between">
        <div className="flex items-center gap-2">
          <div className="bg-indigo-600 p-2 rounded-lg">
            <Languages className="w-6 h-6 text-white" />
          </div>
          <span className="text-xl font-bold bg-clip-text text-transparent bg-gradient-to-r from-indigo-600 to-violet-600">
            LingoLive AI
          </span>
        </div>
        <button className="text-slate-500 hover:text-slate-800 transition-colors">
          <Info className="w-6 h-6" />
        </button>
      </div>
    </header>
  );
};

export default Header;
