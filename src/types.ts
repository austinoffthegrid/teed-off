export interface GameState {
  players: string[];
  phase: 'registration' | 'voting' | 'results' | 'finished';
  currentRound: number;
  totalRounds: number;
  votes: Record<string, string>;
  comments: Record<string, string>;
  votedHistory: Record<string, string[]>;
  roundResults: RoundResult[];
  voteCount: number;
}

export interface RoundResult {
  winner: string;
  runnerUp: string;
  comments: string[];
  repeatWinner: boolean;
  stealChoice: 'steal' | 'keep' | null;
}

export interface PlayerState {
  players: string[];
  phase: 'registration' | 'voting' | 'results' | 'finished';
  currentRound: number;
  totalRounds: number;
  votedHistory: string[];
  roundResult: RoundResult | null;
}

export interface AdminState {
  players: string[];
  phase: 'registration' | 'voting' | 'results' | 'finished';
  currentRound: number;
  totalRounds: number;
  voteCount: number;
  totalPlayers: number;
  roundResult: RoundResult | null;
  allResults: RoundResult[];
}
