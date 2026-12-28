import React, { useMemo } from 'react';
import { Laptop, X } from 'lucide-react';
import { parseInventoryCodes } from '../utils/inventoryCodes';

interface MultiInventoryInputProps {
  value: string;
  onChange: (nextValue: string) => void;
  required?: boolean;
  placeholder?: string;
  accentColor?: 'emerald' | 'red';
}

/**
 * Campo inteligente para uno o múltiples códigos de inventario.
 * Separa automáticamente códigos ingresados con espacios, comas o saltos de línea en chips individuales.
 */
export const MultiInventoryInput: React.FC<MultiInventoryInputProps> = ({
  value,
  onChange,
  required = false,
  placeholder = 'Ej: 740895000012 740895000013 (separe varios con espacio, coma o Enter)',
  accentColor = 'emerald',
}) => {
  const detectedCodes = useMemo(() => parseInventoryCodes(value), [value]);

  const handleRemoveCode = (codeToRemove: string) => {
    const remaining = detectedCodes.filter((c) => c.toLowerCase() !== codeToRemove.toLowerCase());
    onChange(remaining.join(', '));
  };

  const borderClass =
    accentColor === 'red'
      ? 'border-slate-300 dark:border-slate-700 focus:ring-red-500'
      : 'border-unalm-300 dark:border-emerald-700/60 focus:ring-unalm-500';

  return (
    <div className="space-y-2">
      <textarea
        rows={2}
        required={required}
        value={value}
        onChange={(e) => onChange(e.target.value)}
        placeholder={placeholder}
        className={`w-full px-3 py-2 border rounded-xl text-xs bg-white dark:bg-slate-900 focus:ring-2 focus:outline-none font-mono font-bold text-slate-900 dark:text-white shadow-2xs placeholder-slate-400 resize-y ${borderClass}`}
      />

      {detectedCodes.length > 0 && (
        <div className="p-2.5 rounded-xl bg-blue-50/70 dark:bg-blue-950/30 border border-blue-200 dark:border-blue-800/70 space-y-1.5">
          <span className="text-[10.5px] font-extrabold text-blue-800 dark:text-blue-300 block">
            {detectedCodes.length === 1
              ? '1 bien patrimonial detectado:'
              : `${detectedCodes.length} bienes patrimoniales detectados automáticamente por separado:`}
          </span>
          <div className="flex flex-wrap gap-1.5">
            {detectedCodes.map((code) => (
              <span
                key={code}
                className="inline-flex items-center space-x-1 px-2 py-0.5 rounded-lg bg-white dark:bg-slate-900 border border-blue-300 dark:border-blue-700 text-[11px] font-mono font-bold text-blue-900 dark:text-blue-200 shadow-2xs"
              >
                <Laptop className="w-3 h-3 text-blue-600 shrink-0" />
                <span>{code}</span>
                <button
                  type="button"
                  onClick={() => handleRemoveCode(code)}
                  title={`Quitar ${code}`}
                  className="ml-0.5 text-slate-400 hover:text-rose-600 cursor-pointer"
                >
                  <X className="w-3 h-3" />
                </button>
              </span>
            ))}
          </div>
        </div>
      )}
    </div>
  );
};
