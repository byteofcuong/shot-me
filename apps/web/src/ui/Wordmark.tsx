/** "Shot Me" as eight slabs with a few cuts, in the colour of the text around it; `--bg` shows through the cuts. */
export function Wordmark() {
  return (
    <svg className="wordmark" viewBox="0 0 965 847" aria-hidden>
      <path d="M0 0h236v420H0zM243 0h236v420H243zM486 0h236v420H486zM729 0h236v176.4H917.8V420H776.2V176.4H729zM0 427h479v420H0zM486 427h479v420H486z" />
      <g className="cut">
        <path d="M85 140.7h151v9H85zM0 266.7h150v9H0z" />
        <path d="M356.5 0h9v168h-9zM356.5 252h9v168h-9z" />
        <circle cx="604" cy="210" r="34" />
        <path d="M187.5 427h104l-52 260.4zM129.3 578.2h9V847h-9zM340.7 578.2h9V847h-9z" />
        <path d="M629.7 563.2H965v9H629.7zM629.7 701.8H965v9H629.7z" />
      </g>
    </svg>
  );
}
