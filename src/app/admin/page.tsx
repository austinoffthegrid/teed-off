'use client';

import { useEffect, useState, useRef } from 'react';
import { io, Socket } from 'socket.io-client';
import type { AdminState } from '@/types';

export default function AdminPage() {
  const socketRef = useRef<Socket | null>(null);
  const [connected, setConnected] = useState(false);
  const [state, setState] = useState<AdminState | null>(null);

  useEffect(() => {
    const socket = io();
    socketRef.current = socket;

    socket.on('connect', () => {
      setConnected(true);
      socket.emit('admin:join');
    });
    socket.on('disconnect', () => setConnected(false));
    socket.on('admin:state', (s: AdminState) => setState(s));

    return () => { socket.disconnect(); };
  }, []);

  const emit = (event: string) => socketRef.current?.emit(event);

  if (!connected || !state) {
    return <div className="admin-container"><p className="status">Connecting...</p></div>;
  }

  // Registration phase
  if (state.phase === 'registration') {
    return (
      <div className="admin-container">
        <h1>Teed Off — Admin</h1>
        <h2>{state.players.length} Player{state.players.length !== 1 ? 's' : ''} Registered</h2>
        <ul className="player-list">
          {state.players.map(p => <li key={p}>{p}</li>)}
        </ul>
        <button
          className="btn btn-primary"
          onClick={() => emit('admin:startGame')}
          disabled={state.players.length < 2}
        >
          Start Game
        </button>
      </div>
    );
  }

  // Voting phase
  if (state.phase === 'voting') {
    return (
      <div className="admin-container">
        <h1>Teed Off</h1>
        <p className="round-info">Round {state.currentRound} of {state.totalRounds}</p>
        <p className="vote-count">
          Votes: {state.voteCount} / {state.totalPlayers}
        </p>
        <button className="btn btn-primary" onClick={() => emit('admin:closeVoting')}>
          Close Voting
        </button>
        <ResetButton onReset={() => emit('admin:reset')} />
      </div>
    );
  }

  // Results phase
  if (state.phase === 'results' && state.roundResult) {
    const isLastRound = state.currentRound >= state.totalRounds;
    return (
      <div className="admin-container">
        <h1>Round {state.currentRound} Results</h1>
        <div className="result-card">
          <p className="winner-name">{state.roundResult.winner}</p>
          {state.roundResult.comments.length > 0 && (
            <>
              <h2>Anonymous Comments:</h2>
              {state.roundResult.comments.map((c, i) => (
                <div key={i} className="comment">"{c}"</div>
              ))}
            </>
          )}
          {state.roundResult.runnerUp && !state.roundResult.repeatWinner && (
            <p className="spared-name">
              {state.roundResult.runnerUp}, you have been spared
            </p>
          )}
          {state.roundResult.repeatWinner && state.roundResult.runnerUp && (
            state.roundResult.stealChoice === null ? (
              <p className="spared-name">
                {state.roundResult.runnerUp} — Steal {state.roundResult.winner}&apos;s shirt? Or keep this one?
              </p>
            ) : state.roundResult.stealChoice === 'steal' ? (
              <p className="spared-name">
                {state.roundResult.runnerUp} stole {state.roundResult.winner}&apos;s shirt
              </p>
            ) : (
              <p className="spared-name">
                {state.roundResult.runnerUp} kept their own shirt
              </p>
            )
          )}
        </div>
        <button
          className="btn btn-success"
          onClick={() => emit('admin:nextRound')}
        >
          {isLastRound ? 'Finish Game' : 'Next Round'}
        </button>
        <ResetButton onReset={() => emit('admin:reset')} />
      </div>
    );
  }

  // Finished
  if (state.phase === 'finished') {
    return (
      <div className="admin-container">
        <h1>Game Over!</h1>
        <div className="final-results">
          {state.allResults.map((r, i) => (
            <div key={i} className="history-item">
              <span>Round {i + 1}: <strong>{r.winner}</strong></span>
              {r.runnerUp && <span style={{ color: '#777' }}>Spared: {r.runnerUp}</span>}
            </div>
          ))}
        </div>
        <br />
        <button className="btn btn-secondary" onClick={() => emit('admin:reset')}>
          New Game
        </button>
      </div>
    );
  }

  return <div className="admin-container"><p className="status">Loading...</p></div>;
}

function ResetButton({ onReset }: { onReset: () => void }) {
  return (
    <button
      className="btn btn-secondary"
      style={{ marginTop: 30 }}
      onClick={() => { if (confirm('Reset game? All progress will be lost.')) onReset(); }}
    >
      Reset Game
    </button>
  );
}
