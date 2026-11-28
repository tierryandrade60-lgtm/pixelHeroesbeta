/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import {
  forwardRef,
  memo,
  useEffect,
  useImperativeHandle,
  useRef,
  useState,
} from 'react';
import { MessageSquare, Send, X } from 'lucide-react';
import { NpcHudSnapshot } from '../game/npcSystem';
import { useIsPc } from '../utils/platform';

export interface ChatMessageItem {
  id: string;
  playerId: string;
  playerName: string;
  text: string;
  scope?: 'room' | 'global';
  timestampMs: number;
}

export interface SpeechBubbleItem {
  id: string;
  playerId: string;
  playerName: string;
  text: string;
  createdAtMs: number;
  expiresAtMs: number;
}

export interface ChatHudHandle {
  addMessage: (msg: ChatMessageItem) => void;
  openChat: () => void;
}

interface ChatHudProps {
  selfPlayerId: string | null;
  onSendMessage: (text: string, scope: 'room' | 'global') => void;
}

const PURPLE_DOT_PATTERN =
  'radial-gradient(circle, rgba(142, 145, 218, 0.28) 1.45px, transparent 1.55px), radial-gradient(circle, rgba(142, 145, 218, 0.28) 1.45px, transparent 1.55px)';

const PLAYER_NAME_COLORS = [
  '#FFD147',
  '#3CC6B8',
  '#60A5FA',
  '#F472B6',
  '#34D399',
  '#A78BFA',
  '#FB923C',
];

function getPlayerColor(id: string): string {
  let hash = 0;
  for (let i = 0; i < id.length; i++) {
    hash = id.charCodeAt(i) + ((hash << 5) - hash);
  }
  return PLAYER_NAME_COLORS[Math.abs(hash) % PLAYER_NAME_COLORS.length];
}

/**
 * Roblox-inspired semi-transparent compact chat system with Chat / Global tabs and instant frame-synced speech bubbles.
 */
export const ChatHud = memo(
  forwardRef<ChatHudHandle, ChatHudProps>(function ChatHud(
    { selfPlayerId, onSendMessage },
    ref,
  ) {
    const isPc = useIsPc();
    const [isOpen, setIsOpen] = useState(false);
    const [activeTab, setActiveTab] = useState<'room' | 'global'>('global');
    const [messages, setMessages] = useState<ChatMessageItem[]>([]);
    const [inputVal, setInputVal] = useState('');
    const [unreadCount, setUnreadCount] = useState(0);

    const [bubbles, setBubbles] = useState<SpeechBubbleItem[]>([]);
    const bubblesRef = useRef<SpeechBubbleItem[]>([]);
    bubblesRef.current = bubbles;

    const bubbleNodeRefs = useRef<Record<string, HTMLDivElement | null>>({});

    const messagesEndRef = useRef<HTMLDivElement | null>(null);
    const inputRef = useRef<HTMLInputElement | null>(null);

    useImperativeHandle(ref, () => ({
      addMessage(msg: ChatMessageItem) {
        setMessages((prev) => [...prev.slice(-49), msg]);
        if (!isOpen) {
          setUnreadCount((c) => c + 1);
        }

        const now = Date.now();
        const bubble: SpeechBubbleItem = {
          id: `bubble_${Math.random().toString(36).slice(2, 9)}`,
          playerId: msg.playerId,
          playerName: msg.playerName,
          text: msg.text,
          createdAtMs: now,
          expiresAtMs: now + 5000,
        };

        setBubbles((prev) => {
          const active = prev.filter((b) => b.expiresAtMs > now);
          const playerBubbles = active.filter((b) => b.playerId === msg.playerId);
          const otherBubbles = active.filter((b) => b.playerId !== msg.playerId);

          if (playerBubbles.length >= 2) {
            playerBubbles.shift();
          }

          const next = [...otherBubbles, ...playerBubbles, bubble];
          bubblesRef.current = next;
          return next;
        });
      },
      openChat() {
        setIsOpen(true);
        setUnreadCount(0);
        setTimeout(() => inputRef.current?.focus(), 60);
      },
    }));

    useEffect(() => {
      if (isOpen) {
        messagesEndRef.current?.scrollIntoView({ behavior: 'smooth' });
      }
    }, [messages, isOpen, activeTab]);

    // Cleanup expired bubbles every 250ms
    useEffect(() => {
      const interval = setInterval(() => {
        const now = Date.now();
        const active = bubblesRef.current.filter((b) => b.expiresAtMs > now);
        if (active.length !== bubblesRef.current.length) {
          bubblesRef.current = active;
          setBubbles([...active]);
        }
      }, 250);
      return () => clearInterval(interval);
    }, []);

    // Synchronous per-frame update for zero-lag character head tracking
    const updateSnapshots = (snapshots: NpcHudSnapshot[]) => {
      const now = Date.now();
      const currentBubbles = bubblesRef.current;

      for (const b of currentBubbles) {
        const node = bubbleNodeRefs.current[b.id];
        if (!node) continue;
        if (b.expiresAtMs <= now) {
          node.style.display = 'none';
          continue;
        }

        const snap = snapshots.find((s) => s.id === b.playerId);
        if (!snap || !snap.visible) {
          node.style.display = 'none';
          continue;
        }

        const playerBubbles = currentBubbles.filter(
          (item) => item.playerId === b.playerId && item.expiresAtMs > now,
        );
        const bubbleIdx = playerBubbles.findIndex((item) => item.id === b.id);
        const stackOffset = bubbleIdx >= 0 ? bubbleIdx * 38 : 0;

        const left = snap.screenX;
        const top = snap.screenY - 56 - stackOffset;

        node.style.display = 'flex';
        node.style.transform = `translate(${left}px, ${top}px)`;
      }
    };

    useEffect(() => {
      (window as unknown as Record<string, unknown>).__updateChatHudSnapshots = updateSnapshots;
      return () => {
        delete (window as unknown as Record<string, unknown>).__updateChatHudSnapshots;
      };
    }, []);

    const handleSend = (e: React.FormEvent) => {
      e.preventDefault();
      const text = inputVal.trim();
      if (!text) return;
      onSendMessage(text, activeTab);
      setInputVal('');
      inputRef.current?.blur();
    };

    const filteredMessages = messages.filter((m) => {
      if (activeTab === 'global') return true;
      return m.scope === 'room' || !m.scope;
    });

    return (
      <>
        {/* Floating Roblox-style Chat Toggle Button (positioned slightly lower) */}
        <button
          type="button"
          onClick={() => {
            setIsOpen((prev) => {
              const next = !prev;
              if (next) setUnreadCount(0);
              return next;
            });
            if (!isOpen) {
              setTimeout(() => inputRef.current?.focus(), 60);
            }
          }}
          aria-label="Abrir Chat"
          className="pointer-events-auto fixed z-30 flex items-center justify-center rounded-[8px] transition-transform hover:scale-105 active:scale-95 cursor-pointer focus:outline-none focus-visible:ring-2 focus-visible:ring-white select-none"
          style={{
            top: isPc
              ? 'calc(max(20px, var(--stage-safe-top, 0px)) + 148px)'
              : 'calc(max(6px, var(--stage-safe-top, 0px)) + 66px)',
            left: isPc ? 'max(24px, var(--stage-safe-left, 0px))' : 'max(10px, var(--stage-safe-left, 0px))',
            width: isPc ? '48px' : '36px',
            height: isPc ? '48px' : '36px',
            backgroundColor: 'rgba(30, 34, 79, 0.9)',
            backgroundImage: PURPLE_DOT_PATTERN,
            backgroundSize: '10px 10px',
            backgroundPosition: '0 0, 5px 5px',
            border: '2.5px solid #0B0D18',
            boxShadow: '2px 3px 0 rgba(8, 10, 18, 0.85), inset 0 0 0 1.5px rgba(255, 215, 75, 0.3)',
          }}
        >
          <MessageSquare
            size={isPc ? 22 : 17}
            className="text-[#FFD147] drop-shadow-[0_1.5px_0_#0B0D18]"
          />
          {unreadCount > 0 && (
            <span
              className="absolute -top-1.5 -right-1.5 flex h-4.5 min-w-[18px] items-center justify-center rounded-full bg-[#E5283B] px-1 font-cartoon font-extrabold text-[10px] text-white shadow-md animate-bounce"
              style={{ border: '2px solid #0B0D18' }}
            >
              {unreadCount > 9 ? '9+' : unreadCount}
            </span>
          )}
        </button>

        {/* Compact Semi-Transparent Chat Drawer / Panel */}
        {isOpen && (
          <div
            className="pointer-events-auto fixed z-40 flex flex-col overflow-hidden rounded-[12px] shadow-2xl animate-cartoon-pop-in select-none"
            style={{
              top: isPc ? 'calc(max(20px, var(--stage-safe-top, 0px)) + 12px)' : 'max(44px, var(--stage-safe-top, 0px))',
              left: isPc ? 'calc(max(24px, var(--stage-safe-left, 0px)) + 60px)' : 'max(10px, var(--stage-safe-left, 0px))',
              width: isPc ? '320px' : 'calc(100vw - 20px)',
              maxWidth: '340px',
              height: isPc ? '270px' : '230px',
              backgroundColor: 'rgba(18, 20, 43, 0.82)',
              backdropFilter: 'blur(8px)',
              WebkitBackdropFilter: 'blur(8px)',
              backgroundImage: PURPLE_DOT_PATTERN,
              backgroundSize: '10px 10px',
              backgroundPosition: '0 0, 5px 5px',
              border: '2.5px solid #0B0D18',
              boxShadow: '3px 5px 0 rgba(8, 10, 18, 0.9)',
            }}
          >
            {/* Header with Tabs ("Chat" & "Global") */}
            <div
              className="flex items-center justify-between px-3 py-2"
              style={{
                backgroundColor: 'rgba(30, 34, 79, 0.88)',
                borderBottom: '2px solid #0B0D18',
              }}
            >
              <div className="flex items-center gap-1.5">
                <button
                  type="button"
                  onClick={() => setActiveTab('room')}
                  className={`rounded-[5px] px-2.5 py-1 font-cartoon font-extrabold italic uppercase tracking-wide text-[11.5px] transition-transform active:scale-95 cursor-pointer ${
                    activeTab === 'room'
                      ? 'bg-[#FFD147] text-[#0B0D18] shadow-sm'
                      : 'bg-white/10 text-white/80 hover:bg-white/20'
                  }`}
                  style={{
                    border: '1.5px solid #0B0D18',
                  }}
                >
                  Chat
                </button>
                <button
                  type="button"
                  onClick={() => setActiveTab('global')}
                  className={`rounded-[5px] px-2.5 py-1 font-cartoon font-extrabold italic uppercase tracking-wide text-[11.5px] transition-transform active:scale-95 cursor-pointer ${
                    activeTab === 'global'
                      ? 'bg-[#3CC6B8] text-[#0B0D18] shadow-sm'
                      : 'bg-white/10 text-white/80 hover:bg-white/20'
                  }`}
                  style={{
                    border: '1.5px solid #0B0D18',
                  }}
                >
                  Global
                </button>
              </div>

              <button
                type="button"
                onClick={() => setIsOpen(false)}
                className="flex h-6 w-6 items-center justify-center rounded-[5px] bg-[#E5283B] text-white transition-transform active:scale-95 cursor-pointer"
                style={{ border: '1.5px solid #0B0D18', boxShadow: '1px 1.5px 0 rgba(8, 10, 18, 0.9)' }}
                aria-label="Fechar Chat"
              >
                <X size={14} strokeWidth={2.5} />
              </button>
            </div>

            {/* Messages Scroll Area */}
            <div className="flex-1 overflow-y-auto p-2.5 flex flex-col gap-1.5 font-cartoon text-[12px]">
              {filteredMessages.length === 0 ? (
                <div className="flex h-full items-center justify-center text-white/55 italic font-medium text-center px-3">
                  {activeTab === 'global' ? 'Sem mensagens globais.' : 'Sem mensagens na sala.'} Digite algo abaixo!
                </div>
              ) : (
                filteredMessages.map((m) => {
                  const isSelf = m.playerId === selfPlayerId;
                  const nameColor = getPlayerColor(m.playerId);
                  return (
                    <div
                      key={m.id}
                      className="flex flex-col rounded-[6px] p-1.5"
                      style={{
                        backgroundColor: isSelf ? 'rgba(45, 47, 91, 0.7)' : 'rgba(20, 22, 45, 0.75)',
                        border: '1px solid rgba(11, 13, 24, 0.7)',
                      }}
                    >
                      <div className="flex items-center gap-1.5 mb-0.5">
                        <span
                          className="font-extrabold tracking-wide uppercase text-[11px]"
                          style={{ color: nameColor }}
                        >
                          {m.playerName}
                        </span>
                        {isSelf && (
                          <span className="rounded bg-[#FFD147]/20 px-1 py-0.1 text-[8.5px] font-extrabold text-[#FFD147] border border-[#FFD147]/40">
                            Você
                          </span>
                        )}
                      </div>
                      <span className="text-white font-medium break-words leading-tight">
                        {m.text}
                      </span>
                    </div>
                  );
                })
              )}
              <div ref={messagesEndRef} />
            </div>

            {/* Input Footer */}
            <form
              onSubmit={handleSend}
              className="flex items-center gap-1.5 p-2"
              style={{
                backgroundColor: 'rgba(24, 26, 56, 0.88)',
                borderTop: '2px solid #0B0D18',
              }}
            >
              <input
                ref={inputRef}
                type="text"
                value={inputVal}
                onChange={(e) => setInputVal(e.target.value)}
                placeholder={activeTab === 'global' ? 'Conversar no Global...' : 'Conversar na Sala...'}
                maxLength={160}
                className="flex-1 rounded-[6px] px-2.5 py-1.5 font-cartoon font-medium text-[12px] text-white placeholder-white/40 outline-none"
                style={{
                  backgroundColor: 'rgba(15, 17, 38, 0.9)',
                  border: '1.5px solid #0B0D18',
                  boxShadow: 'inset 0 1px 2px rgba(0,0,0,0.5)',
                }}
              />
              <button
                type="submit"
                aria-label="Enviar"
                className="flex items-center justify-center rounded-[6px] bg-[#3CC6B8] px-3 py-1.5 font-cartoon font-extrabold italic uppercase text-[#0B0D18] transition-transform active:scale-95 cursor-pointer"
                style={{
                  border: '1.5px solid #0B0D18',
                  boxShadow: '1px 1.5px 0 rgba(8, 10, 18, 0.9)',
                }}
              >
                <Send size={13} strokeWidth={2.6} />
              </button>
            </form>
          </div>
        )}

        {/* Floating Speech Bubbles Overlay (Zero-lag imperatively updated DOM elements) */}
        {bubbles.map((b) => (
          <div
            key={b.id}
            ref={(el) => {
              bubbleNodeRefs.current[b.id] = el;
            }}
            className="pointer-events-none fixed left-0 top-0 z-30 -translate-x-1/2 -translate-y-full flex flex-col items-center select-none"
            style={{
              display: 'none',
              willChange: 'transform',
            }}
          >
            {/* Bubble Box (Text Only, Roblox Style) */}
            <div
              className="relative max-w-[200px] rounded-[10px] px-2.5 py-1 font-cartoon text-[12px] font-extrabold text-[#0B0D18] shadow-xl"
              style={{
                backgroundColor: '#FFFFFF',
                border: '2px solid #0B0D18',
                boxShadow: '1.5px 2.5px 0 rgba(8, 10, 18, 0.82)',
                wordBreak: 'break-word',
                textAlign: 'center',
              }}
            >
              <span className="leading-tight block">
                {b.text}
              </span>

              {/* Speech Bubble Arrow Triangle */}
              <div
                className="absolute left-1/2 -bottom-2 -translate-x-1/2 w-0 h-0"
                style={{
                  borderLeft: '5px solid transparent',
                  borderRight: '5px solid transparent',
                  borderTop: '6px solid #0B0D18',
                }}
              />
              <div
                className="absolute left-1/2 -bottom-[4px] -translate-x-1/2 w-0 h-0"
                style={{
                  borderLeft: '4px solid transparent',
                  borderRight: '4px solid transparent',
                  borderTop: '5px solid #FFFFFF',
                }}
              />
            </div>
          </div>
        ))}
      </>
    );
  }),
);
