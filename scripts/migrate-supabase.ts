/**
 * Script de migration Supabase : Ancienne base (twjpjzalyvbsdpbzhqln) -> Nouvelle base (jquqmsikvsdymsoglmed)
 *
 * Usage :
 *   OLD_SUPABASE_URL=https://twjpjzalyvbsdpbzhqln.supabase.co \
 *   OLD_SUPABASE_SERVICE_ROLE_KEY=... \
 *   NEW_SUPABASE_URL=https://jquqmsikvsdymsoglmed.supabase.co \
 *   NEW_SUPABASE_SERVICE_ROLE_KEY=... \
 *   npx tsx scripts/migrate-supabase.ts
 *
 * Passer --inspect pour afficher uniquement les colonnes détectées sans écrire.
 */

import 'dotenv/config';
import { createClient, type SupabaseClient } from '@supabase/supabase-js';

const OLD_URL = process.env.OLD_SUPABASE_URL || 'https://twjpjzalyvbsdpbzhqln.supabase.co';
const OLD_KEY = process.env.OLD_SUPABASE_SERVICE_ROLE_KEY;
const NEW_URL = process.env.NEW_SUPABASE_URL || process.env.SUPABASE_URL || 'https://jquqmsikvsdymsoglmed.supabase.co';
const NEW_KEY = process.env.NEW_SUPABASE_SERVICE_ROLE_KEY || process.env.SUPABASE_SERVICE_ROLE_KEY;

const inspectOnly = process.argv.includes('--inspect');

if (!OLD_KEY || !NEW_KEY) {
  console.error('Clés manquantes : définissez OLD_SUPABASE_SERVICE_ROLE_KEY et NEW_SUPABASE_SERVICE_ROLE_KEY.');
  process.exit(1);
}

const oldDb = createClient(OLD_URL, OLD_KEY, { auth: { persistSession: false } });
const newDb = createClient(NEW_URL, NEW_KEY, { auth: { persistSession: false } });

async function findTable(client: SupabaseClient, candidates: string[]) {
  for (const name of candidates) {
    const { data, error } = await client.from(name).select('*').limit(5);
    if (!error && data) {
      return { tableName: name, sample: data };
    }
  }
  return null;
}

async function run() {
  console.log(`Inspection de l'ancienne base : ${OLD_URL}`);
  const carSource = await findTable(oldDb, ['cars', 'voitures', 'vehicles']);
  const driverSource = await findTable(oldDb, ['drivers', 'pilotes', 'profiles', 'users']);

  console.log('Table voitures détectée :', carSource?.tableName ?? 'aucune');
  console.log('Table pilotes détectée  :', driverSource?.tableName ?? 'aucune');

  if (inspectOnly) {
    if (carSource?.sample[0]) console.log('Colonnes voitures :', Object.keys(carSource.sample[0]));
    if (driverSource?.sample[0]) console.log('Colonnes pilotes  :', Object.keys(driverSource.sample[0]));
    return;
  }

  const carIdMap = new Map<string, string>();

  if (carSource) {
    const { data: oldCars, error: carsErr } = await oldDb.from(carSource.tableName).select('*');
    if (carsErr) throw carsErr;

    console.log(`Migration de ${oldCars?.length ?? 0} voiture(s)...`);
    for (const row of oldCars ?? []) {
      const legacyId = String(row.id ?? row.car_id ?? row.name);
      const payload = {
        legacy_id: legacyId,
        name: row.name ?? row.model ?? row.nom ?? 'Modèle inconnu',
        manufacturer: row.manufacturer ?? row.brand ?? row.marque ?? '',
        category: row.category ?? row.class ?? row.categorie ?? 'GT3',
        livery_name: row.livery_name ?? row.livery ?? row.livree ?? null,
        image_url: row.image_url ?? row.image ?? row.photo_url ?? null,
      };

      const { data: inserted, error } = await newDb
        .from('cars')
        .upsert(payload, { onConflict: 'legacy_id' })
        .select('id, legacy_id')
        .single();

      if (error) {
        console.error(`Erreur voiture (${legacyId}):`, error.message);
      } else if (inserted) {
        carIdMap.set(legacyId, inserted.id);
      }
    }
  }

  if (driverSource) {
    const { data: oldDrivers, error: driversErr } = await oldDb.from(driverSource.tableName).select('*');
    if (driversErr) throw driversErr;

    console.log(`Migration de ${oldDrivers?.length ?? 0} pilote(s)...`);
    for (const row of oldDrivers ?? []) {
      const steamId = String(row.steam_id ?? row.steamid ?? row.steamId ?? '').trim();
      if (!steamId) {
        console.warn('Pilote ignoré (steam_id absent) :', row.id ?? row.name);
        continue;
      }

      const oldFavCarId = row.favorite_car_id ?? row.car_id ?? row.voiture_id;
      const mappedCarId = oldFavCarId ? carIdMap.get(String(oldFavCarId)) ?? null : null;

      const payload = {
        legacy_id: row.id ? String(row.id) : steamId,
        steam_id: steamId,
        steam_name: row.steam_name ?? row.nickname ?? row.pseudo ?? row.username ?? `Pilote ${steamId.slice(-4)}`,
        full_name: row.full_name ?? row.name ?? row.nom ?? null,
        avatar_url: row.avatar_url ?? row.avatar ?? null,
        role: row.role === 'founder' || row.is_founder || row.is_admin ? 'founder' : 'driver',
        car_number: row.car_number ?? row.number ?? row.numero ?? null,
        favorite_car_id: mappedCarId,
        country: row.country ?? row.pays ?? null,
        sim_rig: row.sim_rig ?? row.rig ?? null,
        bio: row.bio ?? row.description ?? null,
        is_active: row.is_active ?? true,
      };

      const { error } = await newDb.from('drivers').upsert(payload, { onConflict: 'steam_id' });
      if (error) {
        console.error(`Erreur pilote (${steamId}):`, error.message);
      }
    }
  }

  console.log('Migration terminée.');
}

run().catch((err) => {
  console.error('Échec de la migration :', err);
  process.exit(1);
});
