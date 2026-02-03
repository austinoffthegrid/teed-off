'use client';

import { useEffect, useState, useCallback, useRef } from 'react';
import { io, Socket } from 'socket.io-client';
import type { PlayerState } from '@/types';

export default function PlayerPage() {
  const socketRef = useRef<Socket | null>(null);
  const [connected, setConnected] = useState(false);
  const [name, setName] = useState('');
  const [registeredName, setRegisteredName] = useState('');
  const [state, setState] = useState<PlayerState | null>(null);
  const [selectedVote, setSelectedVote] = useState('');
  const [comment, setComment] = useState('');
  const [hasVoted, setHasVoted] = useState(false);
  const [error, setError] = useState('');

  useEffect(() => {
    const socket = io();
    socketRef.current = socket;

    socket.on('connect', () => setConnected(true));
    socket.on('disconnect', () => setConnected(false));

    socket.on('player:registered', (n: string) => {
      setRegisteredName(n);
      localStorage.setItem('teedoff_name', n);
    });

    socket.on('player:state', (s: PlayerState) => {
      setState(s);
      setHasVoted(false);
      setSelectedVote('');
      setComment('');
      setError('');
    });

    socket.on('player:voted', () => {
      setHasVoted(true);
      setError('');
    });

    socket.on('player:error', (msg: string) => setError(msg));

    socket.on('player:reset', () => {
      setRegisteredName('');
      setState(null);
      setHasVoted(false);
      localStorage.removeItem('teedoff_name');
    });

    // Try rejoin
    const saved = localStorage.getItem('teedoff_name');
    if (saved) {
      socket.emit('player:rejoin', saved);
    }

    return () => { socket.disconnect(); };
  }, []);

  const register = useCallback(() => {
    if (name.trim() && socketRef.current) {
      socketRef.current.emit('player:register', name.trim());
    }
  }, [name]);

  const submitVote = useCallback(() => {
    if (selectedVote && socketRef.current) {
      socketRef.current.emit('player:vote', { votedFor: selectedVote, comment });
    }
  }, [selectedVote, comment]);

  if (!connected) {
    return <div className="container"><p className="status">Connecting...</p></div>;
  }

  // Registration
  if (!registeredName) {
    return (
      <div className="container">
        <h1>Teed Off 👕</h1>
        <input
          className="input"
          placeholder="Enter your name"
          value={name}
          onChange={e => setName(e.target.value)}
          onKeyDown={e => e.key === 'Enter' && register()}
        />
        {error && <p className="error">{error}</p>}
        <button className="btn btn-primary" onClick={register} disabled={!name.trim()}>
          Join Game
        </button>
      </div>
    );
  }

  if (!state) {
    return <div className="container"><p className="status">Waiting for game state...</p></div>;
  }

  // Waiting for game to start
  if (state.phase === 'registration') {
    return (
      <div className="container">
        <h1>Teed Off 👕</h1>
        <p className="status">Welcome, <strong>{registeredName}</strong>!</p>
        <p className="status">Waiting for the game to start...</p>
        <p className="status">{state.players.length} player{state.players.length !== 1 ? 's' : ''} joined</p>
      </div>
    );
  }

  // Voting
  if (state.phase === 'voting') {
    if (hasVoted) {
      return (
        <div className="container">
          <h1>Round {state.currentRound} of {state.totalRounds}</h1>
          <p className="status">Vote submitted! Waiting for results...</p>
        </div>
      );
    }

    return (
      <div className="container">
        <h1>Round {state.currentRound} of {state.totalRounds}</h1>
        <h2>Vote for the worst T-shirt!</h2>
        <div className="vote-grid">
          {state.players.map(p => {
            const disabled = state.votedHistory.includes(p);
            return (
              <button
                key={p}
                className={`vote-btn ${selectedVote === p ? 'selected' : ''}`}
                disabled={disabled}
                onClick={() => setSelectedVote(p)}
              >
                {p}
              </button>
            );
          })}
        </div>
        <textarea
          className="input"
          placeholder="Anonymous comment (optional)"
          value={comment}
          onChange={e => setComment(e.target.value)}
        />
        {error && <p className="error">{error}</p>}
        <button className="btn btn-primary" onClick={submitVote} disabled={!selectedVote}>
          Submit Vote
        </button>
      </div>
    );
  }

  // Results
  if (state.phase === 'results' && state.roundResult) {
    return (
      <div className="container">
        <h1>Round {state.currentRound} Results</h1>
        <div className="result-card">
          <p className="winner-name">{state.roundResult.winner}</p>
          {state.roundResult.comments.length > 0 && (
            <>
              <h2>Comments:</h2>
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
              registeredName === state.roundResult.runnerUp ? (
                <div style={{ marginTop: 20 }}>
                  <p className="spared-name">Steal {state.roundResult.winner}&apos;s shirt? Or keep yours?</p>
                  <div style={{ display: 'flex', gap: 12, marginTop: 12 }}>
                    <button className="btn btn-primary" style={{ flex: 1 }} onClick={() => socketRef.current?.emit('player:stealChoice', 'steal')}>
                      Steal
                    </button>
                    <button className="btn btn-secondary" style={{ flex: 1 }} onClick={() => socketRef.current?.emit('player:stealChoice', 'keep')}>
                      Keep
                    </button>
                  </div>
                </div>
              ) : (
                <p className="status">Waiting for {state.roundResult.runnerUp} to choose...</p>
              )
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
        <p className="status" style={{ fontSize: '0.9rem' }}>waiting for admin to start next round</p>
      </div>
    );
  }

  // Finished
  if (state.phase === 'finished') {
    return (
      <div className="container">
        <h1>Game Over! 🎉</h1>
        <p className="status">Thanks for playing, {registeredName}!</p>
      </div>
    );
  }

  return <div className="container"><p className="status">Waiting...</p></div>;
}
