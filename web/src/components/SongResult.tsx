/** Shared song row: cover and titles, with optional leading controls and an actions menu. */
import type { HTMLAttributes, ReactNode } from 'react';
import type { Song } from '../lib/types';
import { SongCard } from './SongCard';

type Props = {
  song: Song;
  openSong: () => void;
  openArtist: (artist: string) => void;
  className?: string;
  leading?: ReactNode;
  menu?: ReactNode;
} & Omit<HTMLAttributes<HTMLDivElement>, 'className'>;

export function SongResult({ song, openSong, openArtist, className = 'song-result', leading, menu, ...row }: Props) {
  return <div className={className} {...row}>
    {leading}
    <SongCard song={song} openSong={openSong} openArtist={openArtist} />
    {menu}
  </div>;
}
