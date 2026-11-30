export type DriverRole = 'founder' | 'driver';

export interface Car {
  id: string;
  legacy_id?: string | null;
  name: string;
  manufacturer: string;
  category: string;
  livery_name?: string | null;
  image_url?: string | null;
  created_at: string;
}

export interface Driver {
  id: string;
  legacy_id?: string | null;
  steam_id: string;
  steam_name: string;
  full_name?: string | null;
  avatar_url?: string | null;
  role: DriverRole;
  car_number?: number | null;
  favorite_car_id?: string | null;
  favorite_car?: Car | null;
  country?: string | null;
  sim_rig?: string | null;
  bio?: string | null;
  is_active: boolean;
  joined_at: string;
  updated_at: string;
}

export interface Race {
  id: string;
  title: string;
  track_name: string;
  race_date: string;
  car_class: string;
  session_format: string;
  status: 'upcoming' | 'completed' | 'cancelled';
  notes?: string | null;
  created_by_steam_id?: string | null;
  created_at: string;
}

export interface RaceResult {
  id: string;
  race_id: string;
  driver_steam_id: string;
  car_id?: string | null;
  position: number;
  best_lap_ms?: number | null;
  total_time_ms?: number | null;
  gap_ms?: number | null;
  laps_completed: number;
  points: number;
  driver?: Pick<Driver, 'steam_id' | 'steam_name' | 'full_name' | 'car_number' | 'avatar_url'> | null;
  car?: Pick<Car, 'id' | 'name' | 'manufacturer' | 'category'> | null;
}

export interface RaceMedia {
  id: string;
  race_id?: string | null;
  title: string;
  caption?: string | null;
  image_url: string;
  storage_path?: string | null;
  uploaded_by_steam_id?: string | null;
  created_at: string;
  race?: Pick<Race, 'id' | 'title' | 'track_name' | 'race_date'> | null;
}

export interface DriverMessage {
  id: string;
  sender_steam_id: string;
  recipient_steam_id?: string | null;
  content: string;
  created_at: string;
  sender?: {
    steam_id: string;
    steam_name: string;
    avatar_url?: string | null;
    car_number?: number | null;
  } | null;
}

export interface ToastItem {
  id: string;
  title: string;
  description?: string;
  variant: 'success' | 'info' | 'warning';
}

export interface ConfigStatus {
  supabaseUrl: string;
  supabaseConfigured: boolean;
  oldSupabaseConfigured: boolean;
  steamAuthMode: 'openid_live' | 'openid_no_key';
  founderSteamIdConfigured: boolean;
}

export interface AuthSession {
  steam_id: string;
  steam_name: string;
  avatar_url?: string | null;
  role: DriverRole;
  auth_method: 'steam_openid' | 'steam_id_entry';
  driver?: Driver | null;
}

export interface PortalData {
  drivers: Driver[];
  cars: Car[];
  races: Race[];
  results: RaceResult[];
  media: RaceMedia[];
  messages: DriverMessage[];
  supabaseConnected: boolean;
  supabaseError?: string | null;
}
