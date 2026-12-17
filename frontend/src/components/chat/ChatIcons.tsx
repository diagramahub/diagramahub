/**
 * Inline Heroicons-style (outline, 24px grid) icons used by the AI chat.
 * Decorative by default (aria-hidden); the control that holds them carries the label.
 */
interface ChatIconProps {
  className?: string;
}

function Outline({ className = 'w-4 h-4', d }: ChatIconProps & { d: string | string[] }) {
  const paths = Array.isArray(d) ? d : [d];
  return (
    <svg className={className} fill="none" stroke="currentColor" viewBox="0 0 24 24" aria-hidden="true">
      {paths.map((p) => (
        <path key={p} strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d={p} />
      ))}
    </svg>
  );
}

export function SparklesIcon(props: ChatIconProps) {
  return (
    <Outline
      {...props}
      d="M9.813 15.904L9 18.75l-.813-2.846a4.5 4.5 0 00-3.09-3.09L2.25 12l2.846-.813a4.5 4.5 0 003.09-3.09L9 5.25l.813 2.846a4.5 4.5 0 003.09 3.09L15.75 12l-2.846.813a4.5 4.5 0 00-3.09 3.09zM18.259 8.715L18 9.75l-.259-1.035a3.375 3.375 0 00-2.455-2.456L14.25 6l1.036-.259a3.375 3.375 0 002.455-2.456L18 2.25l.259 1.035a3.375 3.375 0 002.456 2.456L21.75 6l-1.035.259a3.375 3.375 0 00-2.456 2.456z"
    />
  );
}

export function LightBulbIcon(props: ChatIconProps) {
  return (
    <Outline
      {...props}
      d="M9.663 17h4.673M12 3v1m6.364 1.636l-.707.707M21 12h-1M4 12H3m3.343-5.657l-.707-.707m2.828 9.9a5 5 0 117.072 0l-.548.547A3.374 3.374 0 0014 18.469V19a2 2 0 11-4 0v-.531c0-.895-.356-1.754-.988-2.386l-.548-.547z"
    />
  );
}

export function SwatchIcon(props: ChatIconProps) {
  return (
    <Outline
      {...props}
      d="M7 21a4 4 0 01-4-4V5a2 2 0 012-2h4a2 2 0 012 2v12a4 4 0 01-4 4zm0 0h12a2 2 0 002-2v-4a2 2 0 00-2-2h-2.343M11 7.343l1.657-1.657a2 2 0 012.828 0l2.829 2.829a2 2 0 010 2.828l-8.486 8.485M7 17h.01"
    />
  );
}

export function AdjustmentsIcon(props: ChatIconProps) {
  return (
    <Outline
      {...props}
      d="M12 6V4m0 2a2 2 0 100 4m0-4a2 2 0 110 4m-6 8a2 2 0 100-4m0 4a2 2 0 110-4m0 4v2m0-6V4m6 6v10m6-2a2 2 0 100-4m0 4a2 2 0 110-4m0 4v2m0-6V4"
    />
  );
}

export function WrenchIcon(props: ChatIconProps) {
  return (
    <Outline
      {...props}
      d={[
        'M11.42 15.17L17.25 21A2.652 2.652 0 0021 17.25l-5.877-5.877M11.42 15.17l2.496-3.03c.317-.384.74-.626 1.208-.766M11.42 15.17l-4.655 5.653a2.548 2.548 0 11-3.586-3.586l6.837-5.63m5.108-.233c.55-.164 1.163-.188 1.743-.14a4.5 4.5 0 004.486-6.336l-3.276 3.277a3.004 3.004 0 01-2.25-2.25l3.276-3.276a4.5 4.5 0 00-6.336 4.486c.091 1.076-.071 2.264-.904 2.95l-.102.085',
      ]}
    />
  );
}

export function CheckIcon(props: ChatIconProps) {
  return <Outline {...props} d="M5 13l4 4L19 7" />;
}

export function CheckCircleIcon(props: ChatIconProps) {
  return <Outline {...props} d="M9 12l2 2 4-4m6 2a9 9 0 11-18 0 9 9 0 0118 0z" />;
}

export function XCircleIcon(props: ChatIconProps) {
  return <Outline {...props} d="M10 14l2-2m0 0l2-2m-2 2l-2-2m2 2l2 2m7-2a9 9 0 11-18 0 9 9 0 0118 0z" />;
}

export function XMarkIcon(props: ChatIconProps) {
  return <Outline {...props} d="M6 18L18 6M6 6l12 12" />;
}

export function CopyIcon(props: ChatIconProps) {
  return (
    <Outline
      {...props}
      d="M8 16H6a2 2 0 01-2-2V6a2 2 0 012-2h8a2 2 0 012 2v2m-6 12h8a2 2 0 002-2v-8a2 2 0 00-2-2h-8a2 2 0 00-2 2v8a2 2 0 002 2z"
    />
  );
}

export function TrashIcon(props: ChatIconProps) {
  return (
    <Outline
      {...props}
      d="M19 7l-.867 12.142A2 2 0 0116.138 21H7.862a2 2 0 01-1.995-1.858L5 7m5 4v6m4-6v6m1-10V4a1 1 0 00-1-1h-4a1 1 0 00-1 1v3M4 7h16"
    />
  );
}

export function ExpandIcon(props: ChatIconProps) {
  return <Outline {...props} d="M4 8V4m0 0h4M4 4l5 5m11-1V4m0 0h-4m4 0l-5 5M4 16v4m0 0h4m-4 0l5-5m11 5v-4m0 4h-4m4 0l-5-5" />;
}

export function ChevronDownIcon(props: ChatIconProps) {
  return <Outline {...props} d="M19 9l-7 7-7-7" />;
}

export function ArrowDownIcon(props: ChatIconProps) {
  return <Outline {...props} d="M19 14l-7 7m0 0l-7-7m7 7V3" />;
}

export function ArrowPathIcon(props: ChatIconProps) {
  return (
    <Outline
      {...props}
      d="M4 4v5h.582m15.356 2A8.001 8.001 0 004.582 9m0 0H9m11 11v-5h-.581m0 0a8.003 8.003 0 01-15.357-2m15.357 2H15"
    />
  );
}

export function SendIcon(props: ChatIconProps) {
  return <Outline {...props} d="M6 12L3.269 3.126A59.768 59.768 0 0121.485 12 59.77 59.77 0 013.27 20.876L5.999 12zm0 0h7.5" />;
}

export function PlusIcon(props: ChatIconProps) {
  return <Outline {...props} d="M12 4v16m8-8H4" />;
}

export function PencilIcon(props: ChatIconProps) {
  return (
    <Outline
      {...props}
      d="M11 5H6a2 2 0 00-2 2v11a2 2 0 002 2h11a2 2 0 002-2v-5m-1.414-9.414a2 2 0 112.828 2.828L11.828 15H9v-2.828l8.586-8.586z"
    />
  );
}

/** Solid square used for "Stop". */
export function StopIcon({ className = 'w-4 h-4' }: ChatIconProps) {
  return (
    <svg className={className} fill="currentColor" viewBox="0 0 24 24" aria-hidden="true">
      <rect x="6" y="6" width="12" height="12" rx="2" />
    </svg>
  );
}

/** Spinner for in-progress states. */
export function SpinnerIcon({ className = 'w-4 h-4' }: ChatIconProps) {
  return (
    <svg className={`animate-spin ${className}`} fill="none" viewBox="0 0 24 24" aria-hidden="true">
      <circle className="opacity-25" cx="12" cy="12" r="10" stroke="currentColor" strokeWidth="4" />
      <path className="opacity-75" fill="currentColor" d="M4 12a8 8 0 018-8V0C5.373 0 0 5.373 0 12h4z" />
    </svg>
  );
}
