import { useEffect, useState } from 'react';
import { Icon, Logo } from './ui';
import { ballotEvents, RATING_BANDS } from './ballots';
import { FEEDBACK_TIPS, GUIDE, JUDGE_BASICS } from './judgeGuide';
import './judgeGuide.css';

/**
 * The judge quick guide (#/judge-guide, #/judge-guide/<event>). Public, no account, works offline once Orator has
 * been opened. Directors print a QR card that opens it, for judge packets and the judges' lounge.
 */
export const judgeGuideHref = (eventId?: string) => eventId ? `#/judge-guide/${eventId}` : '#/judge-guide';

const readRoute = (): string | null => {
  const match = window.location.hash.match(/^#\/judge-guide(?:\/([a-z]+))?\/?$/);
  if (!match) return null;
  return match[1] && GUIDE[match[1]] ? match[1] : '';
};

/** null: not on the guide. '': the guide's front page. Otherwise the event id. */
export function useJudgeGuideRoute(): [string | null, (next: string | null) => void] {
  const [route, setRoute] = useState(readRoute);
  useEffect(() => { const sync = () => setRoute(readRoute()); window.addEventListener('hashchange', sync); return () => window.removeEventListener('hashchange', sync); }, []);
  const go = (next: string | null) => {
    if (next === null) { history.replaceState(null, '', window.location.pathname + window.location.search); setRoute(null); return; }
    window.location.hash = judgeGuideHref(next || undefined);
  };
  return [route, go];
}

const limit = (seconds: number) => `${Math.floor(seconds / 60)}:${String(seconds % 60).padStart(2, '0')}`;
const guideUrl = () => `${window.location.origin}${window.location.pathname}#/judge-guide`;

function QrCard() {
  const [src, setSrc] = useState('');
  const [failed, setFailed] = useState(false);
  useEffect(() => {
    let active = true;
    // Loaded only here, so the QR library stays out of the main bundle.
    import('qrcode').then(qr => qr.toDataURL(guideUrl(), { margin: 1, width: 360, errorCorrectionLevel: 'M' })).then(url => { if (active) setSrc(url); }).catch(() => { if (active) setFailed(true); });
    return () => { active = false; };
  }, []);
  return <section className="panel jg-qr" aria-labelledby="jg-qr-title">
    <div className="jg-qr-text">
      <span className="eyebrow">For directors</span>
      <h2 id="jg-qr-title">Put this guide in every judge packet</h2>
      <p>Print this card for the judges’ lounge, or add the QR code to your judge instructions. It opens this guide on any phone, no account needed.</p>
      <button type="button" className="button button-secondary" onClick={() => window.print()}><Icon name="file"/><span>Print the QR card</span></button>
    </div>
    <figure className="jg-qr-card print-doc">
      {src ? <img src={src} alt="QR code that opens the Orator judge guide" width={180} height={180}/> : <span className="jg-qr-wait" role={failed ? 'status' : undefined}>{failed ? 'Connect to the internet once to make the QR code. The link below works either way.' : 'Making the code…'}</span>}
      <figcaption><strong>New to judging?</strong><span>Scan for a 2-minute guide to each event.</span><small>{guideUrl().replace(/^https?:\/\//, '')}</small></figcaption>
    </figure>
  </section>;
}

function EventGuide({ eventId }: { eventId: string }) {
  const event = ballotEvents.find(item => item.id === eventId)!;
  const guide = GUIDE[eventId];
  return <article className="jg-event" aria-labelledby="jg-event-title">
    <a className="jg-back" href={judgeGuideHref()}><Icon name="arrow" size={14}/> All events</a>
    <span className="eyebrow">Judging {event.name}</span>
    <h1 id="jg-event-title">{event.name}</h1>
    <p className="jg-lede">{guide.purpose}</p>
    <div className="jg-facts">
      <span><Icon name="clock" size={15}/> <strong>{event.time.min ? `${limit(event.time.min)}–${limit(event.time.max)}` : `Up to ${limit(event.time.max)}`}</strong>{event.time.classAMax ? ` (Class A: ${limit(event.time.classAMax)})` : ''}</span>
      {event.time.note && <span><Icon name="info" size={15}/> {event.time.note}</span>}
    </div>
    <section className="panel jg-block"><h2>The big question</h2><p className="jg-big">{guide.listenFor}</p></section>
    <section className="panel jg-block"><h2>What to reward</h2><p className="jg-sub">These are the sections on your ballot. A strong speaker does well on most of them.</p>
      <ul className="jg-criteria">{event.criteria.map(criterion => <li key={criterion.name}><strong>{criterion.name}</strong><span>{criterion.questions.slice(0, 2).join(' ')}</span></li>)}</ul>
    </section>
    {(event.disqualifications.length > 0 || event.commentRule) && <section className="panel jg-block"><h2>Watch for</h2>
      {event.commentRule && <p>{event.commentRule}</p>}
      {event.disqualifications.length > 0 && <><p className="jg-sub">These can disqualify a speaker. If you think one happened, note it on the ballot and tell the tab room; don’t decide alone.</p><ul className="jg-dq">{event.disqualifications.map(item => <li key={item}>{item}</li>)}</ul></>}
    </section>}
    <section className="panel jg-block"><h2>Feedback that helps</h2>
      <div className="jg-compare">
        <div className="jg-good"><span><Icon name="check" size={14}/> Helpful</span><p>“{guide.goodComment}”</p></div>
        <div className="jg-weak"><span><Icon name="close" size={14}/> Not much help</span><p>“{guide.weakComment}”</p></div>
      </div>
    </section>
  </article>;
}

export function JudgeGuideView({ eventId, onClose, dark, setDark }: { eventId: string; onClose: () => void; dark: boolean; setDark: (dark: boolean) => void }) {
  useEffect(() => { window.scrollTo(0, 0); }, [eventId]);
  return <div className="fb-page jg-page">
    <header className="pr-top">
      <a href={judgeGuideHref()} className="pr-brand" aria-label="Orator judge guide"><Logo/><span aria-hidden="true">Judge guide</span></a>
      <nav className="pr-top-links" aria-label="Judge guide">
        <a href="#" onClick={event => { event.preventDefault(); onClose(); }}>Back to Orator</a>
        <button type="button" className="theme-button pr-theme" aria-label={dark ? 'Use light mode' : 'Use dark mode'} aria-pressed={dark} onClick={() => setDark(!dark)}><Icon name={dark ? 'sun' : 'moon'}/></button>
      </nav>
    </header>
    <main id="main" className="fb-main jg-main">
      {eventId ? <EventGuide eventId={eventId}/> : <>
        <span className="eyebrow">Judge guide</span>
        <h1>Ready to judge in two minutes</h1>
        <p className="jg-lede">You don’t need to be a speech expert. Judges are asked to listen like a thoughtful audience member, rank the room, and leave feedback that helps each student improve.</p>
        <section className="panel jg-block" aria-labelledby="jg-basics"><h2 id="jg-basics">The basics</h2><ul className="jg-basics">{JUDGE_BASICS.map(item => <li key={item}><Icon name="check" size={14}/><span>{item}</span></li>)}</ul>
          <p className="jg-sub">Ratings: {RATING_BANDS.map(band => `${band.label} ${band.values[band.values.length - 1]}–${band.values[0]}`).join(' · ')}</p></section>
        <section className="panel jg-block" aria-labelledby="jg-tips"><h2 id="jg-tips">Feedback that helps students</h2><ol className="jg-tips">{FEEDBACK_TIPS.map(tip => <li key={tip.title}><strong>{tip.title}</strong><span>{tip.detail}</span></li>)}</ol></section>
        <section aria-labelledby="jg-events"><h2 id="jg-events" className="jg-h2">Pick your event</h2>
          <ul className="jg-event-list">{ballotEvents.filter(event => GUIDE[event.id]).map(event => <li key={event.id}><a href={judgeGuideHref(event.id)}><strong>{event.name}</strong><span>{GUIDE[event.id].purpose}</span><Icon name="arrow" size={15}/></a></li>)}</ul>
        </section>
        <QrCard/>
      </>}
    </main>
  </div>;
}
