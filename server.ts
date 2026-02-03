import { createServer } from 'http';
import next from 'next';
import { Server } from 'socket.io';
import type { GameState, AdminState, PlayerState, RoundResult } from './src/types';

const dev = process.env.NODE_ENV !== 'production';
const app = next({ dev });
const handle = app.getRequestHandler();

const gameState: GameState = {
  players: [],
  phase: 'registration',
  currentRound: 0,
  totalRounds: 0,
  votes: {},
  comments: {},
  votedHistory: {},
  roundResults: [],
  voteCount: 0,
};

function getAdminState(): AdminState {
  return {
    players: gameState.players,
    phase: gameState.phase,
    currentRound: gameState.currentRound,
    totalRounds: gameState.totalRounds,
    voteCount: Object.keys(gameState.votes).length,
    totalPlayers: gameState.players.length,
    roundResult: gameState.roundResults.length > 0
      ? gameState.roundResults[gameState.roundResults.length - 1]
      : null,
    allResults: gameState.roundResults,
  };
}

function getPlayerState(playerName: string): PlayerState {
  return {
    players: gameState.players,
    phase: gameState.phase,
    currentRound: gameState.currentRound,
    totalRounds: gameState.totalRounds,
    votedHistory: gameState.votedHistory[playerName] || [],
    roundResult: gameState.roundResults.length > 0
      ? gameState.roundResults[gameState.roundResults.length - 1]
      : null,
  };
}

function tallyVotes(): RoundResult {
  const counts: Record<string, number> = {};
  for (const votedFor of Object.values(gameState.votes)) {
    counts[votedFor] = (counts[votedFor] || 0) + 1;
  }

  const sorted = Object.entries(counts).sort((a, b) => b[1] - a[1]);
  const maxVotes = sorted[0]?.[1] || 0;
  const tied = sorted.filter(([, c]) => c === maxVotes);
  const winner = tied[Math.floor(Math.random() * tied.length)][0];

  // Runner-up: second highest, or random from remaining if tie
  const remaining = sorted.filter(([name]) => name !== winner);
  let runnerUp = '';
  if (remaining.length > 0) {
    const secondMax = remaining[0][1];
    const tiedSecond = remaining.filter(([, c]) => c === secondMax);
    runnerUp = tiedSecond[Math.floor(Math.random() * tiedSecond.length)][0];
  }

  const comments = Object.values(gameState.comments).filter(c => c.trim() !== '');

  const previousWinners = gameState.roundResults.map(r => r.winner);
  const repeatWinner = previousWinners.includes(winner);

  return { winner, runnerUp, comments, repeatWinner, stealChoice: null };
}

app.prepare().then(() => {
  const httpServer = createServer((req, res) => {
    handle(req, res);
  });

  const io = new Server(httpServer);

  // Track which socket belongs to which player
  const socketPlayerMap = new Map<string, string>();

  io.on('connection', (socket) => {
    socket.on('admin:join', () => {
      socket.join('admin');
      socket.emit('admin:state', getAdminState());
    });

    socket.on('player:register', (name: string) => {
      const trimmed = name.trim();
      if (!trimmed) return;
      if (gameState.phase !== 'registration') {
        socket.emit('player:error', 'Game is in progress');
        return;
      }
      if (gameState.players.includes(trimmed)) {
        socket.emit('player:error', 'Name already taken');
        return;
      }
      gameState.players.push(trimmed);
      gameState.votedHistory[trimmed] = [];
      socketPlayerMap.set(socket.id, trimmed);
      socket.join('players');
      socket.emit('player:registered', trimmed);
      socket.emit('player:state', getPlayerState(trimmed));
      // Broadcast updated state to all existing players so join count updates
      for (const [sid, pname] of socketPlayerMap) {
        if (sid !== socket.id) {
          io.to(sid).emit('player:state', getPlayerState(pname));
        }
      }
      io.to('admin').emit('admin:state', getAdminState());
    });

    socket.on('player:rejoin', (name: string) => {
      if (gameState.players.includes(name)) {
        socketPlayerMap.set(socket.id, name);
        socket.join('players');
        socket.emit('player:registered', name);
        socket.emit('player:state', getPlayerState(name));
      }
    });

    socket.on('admin:startGame', () => {
      if (gameState.phase !== 'registration' || gameState.players.length < 2) return;
      gameState.totalRounds = gameState.players.length;
      gameState.currentRound = 1;
      gameState.phase = 'voting';
      gameState.votes = {};
      gameState.comments = {};
      io.to('admin').emit('admin:state', getAdminState());
      // Send each player their own state
      for (const [sid, pname] of socketPlayerMap) {
        io.to(sid).emit('player:state', getPlayerState(pname));
      }
    });

    socket.on('player:vote', (data: { votedFor: string; comment: string }) => {
      const playerName = socketPlayerMap.get(socket.id);
      if (!playerName || gameState.phase !== 'voting') return;
      const history = gameState.votedHistory[playerName] || [];
      if (history.includes(data.votedFor)) {
        socket.emit('player:error', 'Already voted for this person in a previous round');
        return;
      }
      if (gameState.votes[playerName]) {
        socket.emit('player:error', 'Already voted this round');
        return;
      }
      gameState.votes[playerName] = data.votedFor;
      gameState.comments[playerName] = data.comment || '';
      io.to('admin').emit('admin:state', getAdminState());
      socket.emit('player:voted');
    });

    socket.on('admin:closeVoting', () => {
      if (gameState.phase !== 'voting') return;
      const result = tallyVotes();
      gameState.roundResults.push(result);
      gameState.phase = 'results';

      // Update voted history
      for (const [voter, votedFor] of Object.entries(gameState.votes)) {
        if (!gameState.votedHistory[voter]) gameState.votedHistory[voter] = [];
        gameState.votedHistory[voter].push(votedFor);
      }

      io.to('admin').emit('admin:state', getAdminState());
      for (const [sid, pname] of socketPlayerMap) {
        io.to(sid).emit('player:state', getPlayerState(pname));
      }
    });

    socket.on('player:stealChoice', (choice: 'steal' | 'keep') => {
      const playerName = socketPlayerMap.get(socket.id);
      if (!playerName || gameState.phase !== 'results') return;
      const lastResult = gameState.roundResults[gameState.roundResults.length - 1];
      if (!lastResult || !lastResult.repeatWinner || lastResult.stealChoice !== null) return;
      if (playerName !== lastResult.runnerUp) return;
      lastResult.stealChoice = choice;
      io.to('admin').emit('admin:state', getAdminState());
      for (const [sid, pname] of socketPlayerMap) {
        io.to(sid).emit('player:state', getPlayerState(pname));
      }
    });

    socket.on('admin:nextRound', () => {
      if (gameState.phase !== 'results') return;
      if (gameState.currentRound >= gameState.totalRounds) {
        gameState.phase = 'finished';
      } else {
        gameState.currentRound++;
        gameState.phase = 'voting';
        gameState.votes = {};
        gameState.comments = {};
      }
      io.to('admin').emit('admin:state', getAdminState());
      for (const [sid, pname] of socketPlayerMap) {
        io.to(sid).emit('player:state', getPlayerState(pname));
      }
    });

    socket.on('admin:reset', () => {
      gameState.players = [];
      gameState.phase = 'registration';
      gameState.currentRound = 0;
      gameState.totalRounds = 0;
      gameState.votes = {};
      gameState.comments = {};
      gameState.votedHistory = {};
      gameState.roundResults = [];
      gameState.voteCount = 0;
      socketPlayerMap.clear();
      io.to('admin').emit('admin:state', getAdminState());
      io.to('players').emit('player:reset');
    });

    socket.on('disconnect', () => {
      socketPlayerMap.delete(socket.id);
    });
  });

  const port = process.env.PORT || 3000;
  httpServer.listen(port, () => {
    console.log(`> Ready on http://localhost:${port}`);
  });
});
