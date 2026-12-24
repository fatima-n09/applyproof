/** The ApplyProof mark: quoted lines beside a source bar. Same drawing as assets/icon.svg. */
export function Mark() {
  return (
    <svg className="mark" viewBox="0 0 16 16" aria-hidden="true">
      <rect width="16" height="16" rx="3.5" fill="#1b2a41" />
      <path fill="#5ec8bc" d="M3 4h2v8H3z" />
      <path fill="#faf7f2" d="M7 4h6v2H7zM7 7h6v2H7zM7 10h4v2H7z" />
    </svg>
  );
}
