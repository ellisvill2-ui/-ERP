import fs from 'node:fs';
import path from 'node:path';
import { InventoryLedgerEngine } from './domain/ledgerEngine';
import { createSeedState } from './seedData';
import type {
  InventoryBalance,
  OmsStateSnapshot,
  ProductSku,
} from '../shared/types';

const DATA_DIR = path.resolve(process.cwd(), 'data');
const DATA_FILE = path.join(DATA_DIR, 'oms_state.json');

export class OmsDataStore {
  public state: OmsStateSnapshot;
  public ledgerEngine!: InventoryLedgerEngine;
  private balanceMap = new Map<string, InventoryBalance>();
  private skuMap = new Map<string, ProductSku>();

  constructor() {
    this.state = this.loadOrSeed();
    this.rebuildEngine();
  }

  private loadOrSeed(): OmsStateSnapshot {
    try {
      if (fs.existsSync(DATA_FILE)) {
        const raw = fs.readFileSync(DATA_FILE, 'utf-8');
        const parsed = JSON.parse(raw) as OmsStateSnapshot;
        if (parsed && Array.isArray(parsed.products) && Array.isArray(parsed.skus)) {
          return parsed;
        }
      }
    } catch {
      // Fallback to fresh seed if corrupted
    }
    const seed = createSeedState();
    this.writeFileSafe(seed);
    return seed;
  }

  private rebuildEngine() {
    this.balanceMap.clear();
    this.skuMap.clear();
    for (const b of this.state.balances) {
      this.balanceMap.set(b.skuId, b);
    }
    for (const s of this.state.skus) {
      this.skuMap.set(s.id, s);
    }
    this.ledgerEngine = new InventoryLedgerEngine(
      this.balanceMap,
      this.state.ledger,
      this.skuMap
    );
  }

  private writeFileSafe(snapshot: OmsStateSnapshot) {
    try {
      if (!fs.existsSync(DATA_DIR)) {
        fs.mkdirSync(DATA_DIR, { recursive: true });
      }
      fs.writeFileSync(DATA_FILE, JSON.stringify(snapshot, null, 2), 'utf-8');
    } catch (err) {
      console.error('Failed to persist oms_state.json:', err);
    }
  }

  public persist() {
    // Sync map values back into state.balances array
    this.state.balances = Array.from(this.balanceMap.values());
    this.writeFileSafe(this.state);
  }

  public resetToSeed(): OmsStateSnapshot {
    this.state = createSeedState();
    this.rebuildEngine();
    this.persist();
    return this.state;
  }

  public syncChannelSnapshotsForSku(skuId: string) {
    const bal = this.balanceMap.get(skuId);
    if (!bal) return;
    const now = new Date().toISOString();
    for (const snap of this.state.channelSnapshots) {
      if (snap.skuId === skuId) {
        snap.ledgerAvailableQty = bal.availableQty;
        snap.reportedQty = bal.availableQty;
        snap.isMismatched = false;
        snap.lastCheckedAt = now;
      }
    }
  }
}

export const omsStore = new OmsDataStore();
