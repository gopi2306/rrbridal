import React, { forwardRef } from 'react'

export interface FormFieldProps extends React.InputHTMLAttributes<HTMLInputElement> {
  label: string
  error?: string
  required?: boolean
  hint?: string
  containerClassName?: string
}

export const FormField = forwardRef<HTMLInputElement, FormFieldProps>(
  ({ label, error, required, hint, containerClassName = '', className = '', id, ...inputProps }, ref) => {
    const inputId = id || (label ? `field-${label.toLowerCase().replace(/[^a-z0-9]+/g, '-')}` : undefined)

    return (
      <div className={`space-y-1 ${containerClassName}`}>
        <div className="flex items-center justify-between">
          <label htmlFor={inputId} className="block text-xs font-medium text-ink-muted">
            {label}
            {required && <span className="text-red-500 ml-0.5">*</span>}
          </label>
          {hint && <span className="text-[10px] text-ink-faint">{hint}</span>}
        </div>

        <input
          id={inputId}
          ref={ref}
          aria-invalid={Boolean(error)}
          aria-describedby={error ? `${inputId}-error` : undefined}
          className={`w-full rounded-xl border px-3.5 py-2.5 text-xs transition bg-white/80 text-ink shadow-[inset_0_1px_0_rgba(255,255,255,0.9)] backdrop-blur placeholder:text-ink-faint focus:outline-none ${
            error
              ? 'border-red-400 focus:border-red-500 focus:ring-1 focus:ring-red-500/20 bg-red-50/20'
              : 'border-white/80 ring-1 ring-ink/10 focus:border-brand/40 focus:bg-white focus:ring-2 focus:ring-brand/30'
          } ${className}`}
          {...inputProps}
        />

        {error ? (
          <p id={`${inputId}-error`} className="text-[11px] font-medium text-red-600 flex items-center gap-1 mt-0.5">
            <svg className="w-3 h-3 shrink-0 text-red-500" viewBox="0 0 20 20" fill="currentColor">
              <path
                fillRule="evenodd"
                d="M18 10a8 8 0 11-16 0 8 8 0 0116 0zm-7 4a1 1 0 11-2 0 1 1 0 012 0zm-1-9a1 1 0 00-1 1v4a1 1 0 102 0V6a1 1 0 00-1-1z"
                clipRule="evenodd"
              />
            </svg>
            <span>{error}</span>
          </p>
        ) : null}
      </div>
    )
  },
)

FormField.displayName = 'FormField'
