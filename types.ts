
export type Language = {
  code: string;
  name: string;
  flag: string;
  instruction: string;
};

export type Message = {
  id: string;
  role: 'user' | 'model';
  text: string;
  timestamp: number;
};

export enum AppStatus {
  IDLE = 'IDLE',
  CONNECTING = 'CONNECTING',
  ACTIVE = 'ACTIVE',
  ERROR = 'ERROR'
}
