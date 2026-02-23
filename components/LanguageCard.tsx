
import React from 'react';
import { Language } from '../types';

interface LanguageCardProps {
  language: Language;
  isSelected: boolean;
  onSelect: (lang: Language) => void;
  disabled?: boolean;
}

const LanguageCard: React.FC<LanguageCardProps> = ({ language, isSelected, onSelect, disabled }) => {
  return (
    <button
      onClick={() => !disabled && onSelect(language)}
      disabled={disabled}
      className={`flex items-center gap-4 p-4 rounded-xl border-2 transition-all text-left ${
        isSelected
          ? 'border-indigo-600 bg-indigo-50 shadow-sm'
          : 'border-slate-200 hover:border-indigo-300 bg-white'
      } ${disabled ? 'opacity-50 cursor-not-allowed' : ''}`}
    >
      <span className="text-3xl">{language.flag}</span>
      <div>
        <h3 className="font-semibold text-slate-800">{language.name}</h3>
        <p className="text-xs text-slate-500">Native audio tutor</p>
      </div>
    </button>
  );
};

export default LanguageCard;
