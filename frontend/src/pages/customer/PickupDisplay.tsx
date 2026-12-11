import { useEffect, useLayoutEffect, useRef, useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { useParams } from 'react-router-dom';
import './PickupDisplay.css';
import { Maximize, Minimize } from 'lucide-react';

type Board = { preparing: string[]; ready: string[] };


function TokenPanel({ title, tokens, ready = false }: { title: string; tokens: string[]; ready?: boolean }) {
  const grid = useRef<HTMLUListElement>(null);
  const [rows, setRows] = useState(1);
  useLayoutEffect(() => {
    const list = grid.current;
    if (!list) return;
    const measure = () => {
      const tracks = getComputedStyle(list).gridTemplateRows.trim().split(/\s+/);
      setRows(Math.max(1, tracks.filter(track => parseFloat(track) > 0).length));
    };
    measure();
    const observer = new ResizeObserver(measure);
    observer.observe(list);
    return () => observer.disconnect();
  }, []);
  const tokensPerPage = rows * 2;
  const pages = Math.ceil(tokens.length / tokensPerPage);
  const [page, setPage] = useState(0);
  useEffect(() => {
    setPage(0);
    if (pages <= 1) return;
    const timer = window.setInterval(() => setPage(current => (current + 1) % pages), 6000);
    return () => window.clearInterval(timer);
  }, [pages]);

  const start = Math.min(page, Math.max(0, pages - 1)) * tokensPerPage;
  return <section aria-label={title} className={ready ? 'pickup-panel pickup-ready' : 'pickup-panel'}>
    <h1>{title}</h1>
    <ul ref={grid} className="pickup-tokens">
      {tokens.slice(start, start + tokensPerPage).map((token, i) =>
        <li key={token + i}>
          <span style={{ fontSize: `min(6.8vh, 6rem, 88cqh, ${95 / token.length}cqw)` }}>{token}</span>
        </li>)}
    </ul>
  </section>;
}

export default function PickupDisplay() {
  const { token } = useParams();
  const [fullscreen, setFullscreen] = useState(false);
  useEffect(() => {
    const update = () => setFullscreen(Boolean(document.fullscreenElement));
    document.addEventListener('fullscreenchange', update);
    return () => document.removeEventListener('fullscreenchange', update);
  }, []);
  const board = useQuery({
    queryKey: ['pickup-display', token],
    queryFn: async ({ signal }): Promise<Board | null> => {
      const response = await fetch('/api/pickup/board/' + encodeURIComponent(token ?? ''), { signal, credentials: 'omit', cache: 'no-store' });
      if (response.status === 404) return null;
      if (!response.ok) throw new Error('Pickup display disconnected');
      return (await response.json()).data;
    },
    networkMode: 'always', retry: false, refetchInterval: 5000, refetchOnWindowFocus: 'always',
  });

  if (!board.data || board.isError) {
    return <main role="status" className="grid h-dvh place-items-center bg-[#FBF4EA] text-xl font-semibold text-[#3A0A0F]">
      {board.isError ? 'Reconnecting to the kitchen…' : board.isPending ? 'Loading pickup display…' : 'Pickup display unavailable'}
    </main>;
  }
  return <main className="pickup-board group">
    <TokenPanel title="Preparing" tokens={board.data.preparing} />
    <TokenPanel title="Ready for pickup" tokens={board.data.ready} ready />
    {document.fullscreenEnabled && <button type="button" aria-label={fullscreen ? 'Exit full screen' : 'Enter full screen'}
      className="absolute bottom-3 right-3 rounded-lg bg-black/60 p-2 text-white opacity-0 hover:opacity-100 focus-visible:opacity-100 group-hover:opacity-100"
      onClick={() => { void (fullscreen ? document.exitFullscreen() : document.documentElement.requestFullscreen()).catch(() => { }); }}>
      {fullscreen ? <Minimize size={20} /> : <Maximize size={20} />}
    </button>}
  </main>;
}
