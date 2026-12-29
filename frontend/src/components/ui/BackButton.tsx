export default function BackButton({ label, onClick }: { label: string; onClick: () => void }) {
  return (
    <button type="button" onClick={onClick} className="inline-flex min-h-11 items-center gap-2 text-sm text-[#4ADE80] hover:underline">
      <span aria-hidden="true">&larr;</span>{label}
    </button>
  );
}
