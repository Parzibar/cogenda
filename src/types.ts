export type EventItem = {
  id: string;
  title: string;
  startAt: string;
  endAt: string;
  allDay: boolean;
  description: string;
  resourceIds: string[];
  createdAt: string;
  updatedAt: string;
};

export type Resource = {
  id: string;
  type: 'file' | 'link' | 'shortcut';
  name: string;
  description: string;
  tags: string[];
  url?: string;
  desktopAppId?: string;
  blob?: Blob;
  mimeType?: string;
  size?: number;
  createdAt: string;
  updatedAt: string;
};

export type Recommendation = {
  id: string;
  eventId: string;
  resourceId: string;
  rank: number;
  reason: string;
  generatedAt: string;
  source: 'local' | 'ai';
};
