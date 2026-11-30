import { useEffect, useMemo, useRef, useState } from 'react';
import { MessageSquare, Send, Users } from 'lucide-react';
import type { AuthSession, Driver, DriverMessage } from '../types/racing';
import { formatDateFr } from '../utils/formatters';

interface MessagesViewProps {
  session: AuthSession;
  drivers: Driver[];
  messages: DriverMessage[];
  onSendMessage: (recipientSteamId: string | null, content: string) => Promise<boolean>;
}

export function MessagesView({
  session,
  drivers,
  messages,
  onSendMessage,
}: MessagesViewProps) {
  // 'team' = canal général de l'équipe, otherwise steam_id of the recipient driver
  const [activeChannel, setActiveChannel] = useState<string>('team');
  const [draft, setDraft] = useState('');
  const [sending, setSending] = useState(false);
  const bottomRef = useRef<HTMLDivElement | null>(null);

  const otherDrivers = useMemo(
    () => drivers.filter((d) => d.steam_id !== session.steam_id),
    [drivers, session.steam_id]
  );

  const activeDriver = useMemo(
    () => otherDrivers.find((d) => d.steam_id === activeChannel) || null,
    [otherDrivers, activeChannel]
  );

  const visibleMessages = useMemo(() => {
    if (activeChannel === 'team') {
      return messages.filter((m) => !m.recipient_steam_id);
    }
    return messages.filter(
      (m) =>
        (m.sender_steam_id === session.steam_id && m.recipient_steam_id === activeChannel) ||
        (m.sender_steam_id === activeChannel && m.recipient_steam_id === session.steam_id)
    );
  }, [messages, activeChannel, session.steam_id]);

  useEffect(() => {
    bottomRef.current?.scrollIntoView({ behavior: 'smooth' });
  }, [visibleMessages.length, activeChannel]);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    const text = draft.trim();
    if (!text || sending) return;
    setSending(true);
    try {
      const ok = await onSendMessage(activeChannel === 'team' ? null : activeChannel, text);
      if (ok) setDraft('');
    } finally {
      setSending(false);
    }
  };

  const resolveSenderName = (msg: DriverMessage) => {
    if (msg.sender?.steam_name) return msg.sender.steam_name;
    if (msg.sender_steam_id === session.steam_id) return session.steam_name;
    const found = drivers.find((d) => d.steam_id === msg.sender_steam_id);
    return found?.steam_name || `Pilote ${msg.sender_steam_id.slice(-4)}`;
  };

  return (
    <div className="space-y-6">
      <div className="border-b border-white/10 pb-4">
        <h1 className="font-display text-3xl font-extrabold uppercase tracking-wide text-white">
          Messagerie Pilotes
        </h1>
        <p className="mt-1 text-sm text-slate-400">
          Canal paddock de l’écurie et échanges directs entre pilotes
        </p>
      </div>

      <div className="grid grid-cols-1 gap-6 lg:grid-cols-12">
        {/* Left Sidebar: Team channel + Direct messages list */}
        <aside className="lg:col-span-4 rounded-lg border border-white/10 bg-[#0E0F13] p-4 space-y-5">
          <div>
            <div className="text-xs font-semibold uppercase tracking-wider text-slate-400">
              Canal d’équipe
            </div>
            <button
              type="button"
              onClick={() => setActiveChannel('team')}
              className={`mt-2 flex w-full items-center justify-between rounded border px-3.5 py-3 text-left transition-colors ${
                activeChannel === 'team'
                  ? 'border-[#9EE600] bg-[#141821]'
                  : 'border-white/10 bg-[#07070A] hover:border-white/25'
              }`}
            >
              <div className="flex items-center gap-3 min-w-0">
                <div className="flex h-9 w-9 items-center justify-center rounded bg-[#9EE600]/15 text-[#9EE600] shrink-0">
                  <Users className="h-4 w-4" />
                </div>
                <div className="min-w-0">
                  <div className="truncate text-sm font-semibold text-white">
                    Paddock Général 21RT
                  </div>
                  <div className="truncate text-xs text-slate-400">
                    Tous les pilotes connectés
                  </div>
                </div>
              </div>
            </button>
          </div>

          <div>
            <div className="text-xs font-semibold uppercase tracking-wider text-slate-400">
              Messages privés ({otherDrivers.length})
            </div>
            {otherDrivers.length === 0 ? (
              <p className="mt-2 rounded border border-white/10 bg-[#07070A] p-3 text-xs text-slate-500">
                Les pilotes enregistrés dans Supabase apparaîtront ici pour vos conversations
                privées.
              </p>
            ) : (
              <div className="mt-2 max-h-[380px] space-y-1.5 overflow-y-auto pr-1">
                {otherDrivers.map((driver) => {
                  const isActive = activeChannel === driver.steam_id;
                  return (
                    <button
                      key={driver.steam_id}
                      type="button"
                      onClick={() => setActiveChannel(driver.steam_id)}
                      className={`flex w-full items-center gap-3 rounded border px-3 py-2.5 text-left transition-colors ${
                        isActive
                          ? 'border-[#9EE600] bg-[#141821]'
                          : 'border-white/10 bg-[#07070A] hover:border-white/25'
                      }`}
                    >
                      {driver.avatar_url ? (
                        <img
                          src={driver.avatar_url}
                          alt={driver.steam_name}
                          referrerPolicy="no-referrer"
                          className="h-8 w-8 rounded border border-white/15 object-cover shrink-0"
                        />
                      ) : (
                        <div className="flex h-8 w-8 items-center justify-center rounded border border-white/15 bg-[#15171E] text-xs font-bold text-[#9EE600] shrink-0">
                          {driver.steam_name.slice(0, 2).toUpperCase()}
                        </div>
                      )}
                      <div className="min-w-0 flex-1">
                        <div className="truncate text-sm font-semibold text-white">
                          {driver.steam_name}
                        </div>
                        <div className="truncate font-mono text-[11px] tabular-nums text-slate-500">
                          {driver.car_number ? `#${driver.car_number} · ` : ''}
                          {driver.steam_id}
                        </div>
                      </div>
                    </button>
                  );
                })}
              </div>
            )}
          </div>
        </aside>

        {/* Right Conversation Panel */}
        <section className="lg:col-span-8 flex h-[540px] flex-col rounded-lg border border-white/10 bg-[#0E0F13]">
          {/* Conversation Header */}
          <div className="flex items-center justify-between border-b border-white/10 px-5 py-3.5">
            <div className="flex items-center gap-3">
              <MessageSquare className="h-4 w-4 text-[#9EE600]" />
              <div>
                <h2 className="font-display text-xl font-bold uppercase text-white">
                  {activeChannel === 'team'
                    ? 'Paddock Général 21RT'
                    : activeDriver?.steam_name || 'Conversation'}
                </h2>
                <p className="text-xs text-slate-400">
                  {activeChannel === 'team'
                    ? 'Discussions ouvertes à toute l’équipe'
                    : activeDriver
                    ? `Message privé · ${activeDriver.steam_id}`
                    : 'Échange direct'}
                </p>
              </div>
            </div>
          </div>

          {/* Message List */}
          <div className="flex-1 overflow-y-auto p-5 space-y-4">
            {visibleMessages.length === 0 ? (
              <div className="flex h-full flex-col items-center justify-center text-center text-sm text-slate-500">
                <p>Aucun message dans cette conversation pour le moment.</p>
                <p className="mt-1 text-xs">Envoyez le premier message ci-dessous.</p>
              </div>
            ) : (
              visibleMessages.map((msg) => {
                const isMine = msg.sender_steam_id === session.steam_id;
                const senderName = resolveSenderName(msg);
                return (
                  <div
                    key={msg.id}
                    className={`flex flex-col ${isMine ? 'items-end' : 'items-start'}`}
                  >
                    <div className="mb-1 flex items-center gap-2 text-[11px] text-slate-400">
                      <span className="font-semibold text-slate-200">{senderName}</span>
                      <span aria-hidden="true">·</span>
                      <span className="font-mono tabular-nums">{formatDateFr(msg.created_at)}</span>
                    </div>
                    <div
                      className={`max-w-[82%] rounded-lg px-4 py-2.5 text-sm leading-relaxed ${
                        isMine
                          ? 'bg-[#9EE600] text-[#07070A] font-medium'
                          : 'border border-white/10 bg-[#15171E] text-slate-100'
                      }`}
                    >
                      {msg.content}
                    </div>
                  </div>
                );
              })
            )}
            <div ref={bottomRef} />
          </div>

          {/* Input Form */}
          <form
            onSubmit={handleSubmit}
            className="flex items-center gap-3 border-t border-white/10 p-4"
          >
            <input
              type="text"
              value={draft}
              onChange={(e) => setDraft(e.target.value)}
              placeholder={
                activeChannel === 'team'
                  ? 'Écrire un message au paddock...'
                  : `Écrire à ${activeDriver?.steam_name || 'ce pilote'}...`
              }
              aria-label="Message"
              className="flex-1 rounded border border-white/15 bg-[#07070A] px-4 py-2.5 text-sm text-white placeholder:text-slate-500 focus:border-[#9EE600] focus:outline-none"
            />
            <button
              type="submit"
              disabled={sending || !draft.trim()}
              className="inline-flex items-center gap-2 rounded bg-[#9EE600] px-4 py-2.5 text-xs font-bold uppercase tracking-wide text-[#07070A] transition-colors hover:bg-[#B4FF1A] disabled:opacity-50 whitespace-nowrap shrink-0"
            >
              <Send className="h-3.5 w-3.5" />
              <span>{sending ? 'Envoi...' : 'Envoyer'}</span>
            </button>
          </form>
        </section>
      </div>
    </div>
  );
}
