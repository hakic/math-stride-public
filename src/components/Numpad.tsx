import React from 'react';
import { Delete, Check } from 'lucide-react';
import { sounds } from '../sound';

interface NumpadProps {
  onDigit: (digit: string) => void;
  onBackspace: () => void;
  onSubmit: () => void;
  disabled?: boolean;
  /** Show a decimal point key (for decimal questions). */
  showDecimal?: boolean;
}

export const Numpad: React.FC<NumpadProps> = ({
  onDigit,
  onBackspace,
  onSubmit,
  disabled = false,
  showDecimal = false,
}) => {
  // Telephone layout (1-2-3 at top, 0 at bottom) - preferred for kids on touchscreens
  const buttons = [
    { label: '1', value: '1' },
    { label: '2', value: '2' },
    { label: '3', value: '3' },
    { label: '4', value: '4' },
    { label: '5', value: '5' },
    { label: '6', value: '6' },
    { label: '7', value: '7' },
    { label: '8', value: '8' },
    { label: '9', value: '9' },
    ...(showDecimal
      ? [
          { label: '.', value: '.' },
          { label: '0', value: '0' },
          { label: 'CLEAR', action: 'backspace' },
          { label: 'OK', action: 'submit' },
        ]
      : [
          { label: 'CLEAR', action: 'backspace' },
          { label: '0', value: '0' },
          { label: 'OK', action: 'submit' },
        ]),
  ];

  const handleClick = (btn: { label: string; value?: string; action?: string }) => {
    if (disabled) return;

    sounds.playKeyClick();

    if (btn.action === 'backspace') {
      onBackspace();
    } else if (btn.action === 'submit') {
      onSubmit();
    } else if (btn.value !== undefined) {
      onDigit(btn.value);
    }
  };

  return (
    <div className="w-full max-w-sm mx-auto p-2 select-none touch-manipulation">
      <div className="grid grid-cols-3 gap-3">
        {buttons.map((btn, index) => {
          const isSubmit = btn.action === 'submit';
          const isBackspace = btn.action === 'backspace';

          const isWide = isSubmit && showDecimal;
          let btnClass = (isWide ? "col-span-3 " : "") + "h-16 md:h-18 rounded-2xl font-bold text-2xl md:text-3xl flex items-center justify-center transition-all duration-75 active:scale-92 cursor-pointer shadow-sm border ";
          
          if (isSubmit) {
            btnClass += "bg-emerald-500 hover:bg-emerald-600 text-white border-emerald-600 active:bg-emerald-700";
          } else if (isBackspace) {
            btnClass += "bg-slate-100 hover:bg-slate-200 text-slate-700 border-slate-300 active:bg-slate-300";
          } else {
            btnClass += "bg-white hover:bg-slate-50 text-slate-800 border-slate-200 active:bg-blue-50 active:border-blue-300 active:text-blue-600";
          }

          return (
            <button
              key={index}
              type="button"
              disabled={disabled}
              aria-label={isBackspace ? 'Delete' : isSubmit ? 'Submit' : btn.value === '.' ? 'Decimal point' : btn.label}
              onMouseDown={(e) => e.preventDefault()} // Prevents stealing focus from hardware keyboard input on desktop
              onClick={() => handleClick(btn)}
              className={btnClass}
            >
              {isBackspace ? (
                <Delete className="w-7 h-7" />
              ) : isSubmit ? (
                <div className="flex items-center gap-1 font-bold text-xl">
                  <Check className="w-7 h-7" />
                </div>
              ) : (
                btn.label
              )}
            </button>
          );
        })}
      </div>
    </div>
  );
};
