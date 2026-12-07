import { useState } from 'react';
import {
  ShoppingCart,
  CheckCircle2,
  ChevronDown,
  ChevronUp,
  AlertTriangle,
  Sparkles,
} from 'lucide-react';
import { GroceryProvider, useGrocery } from '../context/GroceryContext';
import { useApp } from '../context/AppContext';
import { runAiPrompt, parseAiJsonArray } from '../services/aiService';
import GroceryHeader from '../components/grocery/GroceryHeader';
import GroceryQuickAdd from '../components/grocery/GroceryQuickAdd';
import GroceryCategoryFilter from '../components/grocery/GroceryCategoryFilter';
import GroceryItemCard from '../components/grocery/GroceryItemCard';
import GroceryEditModal from '../components/grocery/GroceryEditModal';
import GroceryListModal from '../components/grocery/GroceryListModal';
import Modal from '../components/ui/Modal';
import EmptyStateCard from '../components/common/EmptyStateCard';
import type { GroceryItem, GroceryList, GroceryCategory, GroceryUnit } from '../types/grocery';

const VALID_GROCERY_CATEGORIES: GroceryCategory[] = [
  'fruits',
  'vegetables',
  'dairy',
  'meat-seafood',
  'snacks',
  'beverages',
  'bakery',
  'grains-staples',
  'household',
  'personal-care',
  'other',
];

const VALID_GROCERY_UNITS: GroceryUnit[] = [
  'kg',
  'g',
  'litre',
  'ml',
  'pcs',
  'packs',
  'bottles',
  'cans',
  'box',
  'bunch',
];

function GroceryContent() {
  const {
    activeList,
    filteredPendingItems,
    filteredPurchasedItems,
    activeListItems,
    createList,
    renameList,
    addItem,
    updateItem,
    deleteItem,
  } = useGrocery();
  const { settings } = useApp();

  // AI Quick List state
  const [aiListPrompt, setAiListPrompt] = useState('');
  const [aiListLoading, setAiListLoading] = useState(false);
  const [aiListStatus, setAiListStatus] = useState<{ type: 'success' | 'error'; text: string } | null>(null);

  const handleGenerateAiGroceryList = async (e: React.FormEvent) => {
    e.preventDefault();
    const goal = aiListPrompt.trim();
    if (!goal || aiListLoading) return;
    setAiListLoading(true);
    setAiListStatus(null);
    const res = await runAiPrompt(
      `Generate a grocery shopping list for: "${goal}".\nReturn ONLY a raw JSON array of 4 to 10 items. Each item object must have:\n{"name": "Item Name", "quantity": 1, "unit": "kg|g|litre|ml|pcs|packs|bottles|cans|box|bunch", "category": "fruits|vegetables|dairy|meat-seafood|snacks|beverages|bakery|grains-staples|household|personal-care|other"}\nNo markdown or extra prose.`,
      'You are a smart kitchen & grocery planner. Output strictly valid JSON arrays.',
      {
        provider: settings.aiSettings?.provider || 'gemini',
        model: settings.aiSettings?.model,
      }
    );
    setAiListLoading(false);

    if (!res.success || !res.text) {
      setAiListStatus({ type: 'error', text: res.error || 'Failed to generate grocery list.' });
      return;
    }

    const parsed = parseAiJsonArray<{
      name?: string;
      quantity?: number;
      unit?: string;
      category?: string;
    }>(res.text);
    if (!parsed || parsed.length === 0) {
      setAiListStatus({ type: 'error', text: 'AI response could not be parsed into grocery items.' });
      return;
    }

    let addedCount = 0;
    for (const raw of parsed.slice(0, 12)) {
      const name = String(raw.name || '').trim();
      if (!name) continue;
      const cat = VALID_GROCERY_CATEGORIES.includes(raw.category as GroceryCategory)
        ? (raw.category as GroceryCategory)
        : 'other';
      const unit = VALID_GROCERY_UNITS.includes(raw.unit as GroceryUnit)
        ? (raw.unit as GroceryUnit)
        : 'pcs';
      const qty = typeof raw.quantity === 'number' && raw.quantity > 0 ? raw.quantity : 1;
      addItem({
        name,
        quantity: qty,
        unit,
        category: cat,
      });
      addedCount++;
    }

    if (addedCount > 0) {
      setAiListPrompt('');
      setAiListStatus({ type: 'success', text: `Added ${addedCount} AI-generated items to "${activeList?.name || 'Active List'}".` });
    } else {
      setAiListStatus({ type: 'error', text: 'No valid grocery items generated.' });
    }
  };

  // Modals state
  const [editingItem, setEditingItem] = useState<GroceryItem | null>(null);
  const [deletingItem, setDeletingItem] = useState<GroceryItem | null>(null);
  const [isCreateListModalOpen, setIsCreateListModalOpen] = useState(false);
  const [renamingList, setRenamingList] = useState<GroceryList | null>(null);
  const [showPurchasedSection, setShowPurchasedSection] = useState(true);

  const handleConfirmDelete = () => {
    if (deletingItem) {
      deleteItem(deletingItem.id);
      setDeletingItem(null);
    }
  };

  const hasAnyItemsInActiveList = activeListItems.length > 0;

  const focusQuickAddItem = () => {
    const inputEl = document.getElementById('grocery-quick-add-input') as HTMLInputElement | null;
    if (inputEl) {
      inputEl.scrollIntoView({ behavior: 'smooth', block: 'center' });
      inputEl.focus();
    }
  };

  return (
    <div
      className="composite-page"
      style={{
        maxWidth: '100vw',
        overflowX: 'hidden',
        boxSizing: 'border-box',
        width: '100%',
        height: '100%',
      }}
    >
      {/* Top Header */}
      <header className="composite-header">
        <div className="composite-header-top">
          <div>
            <h1 className="composite-title">
              <span
                style={{
                  width: '28px',
                  height: '28px',
                  borderRadius: 'var(--radius-md)',
                  background: 'var(--success-soft)',
                  border: '1px solid var(--success-border)',
                  color: 'var(--success)',
                  display: 'inline-flex',
                  alignItems: 'center',
                  justifyContent: 'center',
                  flexShrink: 0,
                }}
              >
                <ShoppingCart size={15} />
              </span>
              <span>Grocery List</span>
              <span className="badge badge-success">
                {activeList?.name || 'Smart Shopping'}
              </span>
            </h1>
            <p className="composite-subtitle">
              Smart grocery checklists, pantry tracking, multiple lists &amp; estimated budgets
            </p>
          </div>
        </div>
      </header>

      {/* Scrollable Content Container */}
      <div
        className="composite-content"
        style={{
          padding: 'clamp(0.75rem, 2vw, 1.5rem)',
          paddingBottom: '6rem',
          maxWidth: '1280px',
          width: '100%',
          margin: '0 auto',
          boxSizing: 'border-box',
        }}
      >
        {/* Lists Switcher, Metrics & Shopping Progress Header */}
        <GroceryHeader
          onOpenCreateListModal={() => setIsCreateListModalOpen(true)}
          onOpenRenameListModal={() => setRenamingList(activeList || null)}
        />

        {/* AI Quick List Generator */}
        <form
          onSubmit={handleGenerateAiGroceryList}
          className="card"
          style={{
            display: 'flex',
            flexWrap: 'wrap',
            alignItems: 'center',
            gap: '8px',
            marginBottom: '0.75rem',
            padding: '0.75rem 0.9rem',
            borderColor: 'var(--success-border)',
          }}
        >
          <Sparkles size={16} style={{ color: 'var(--success)', flexShrink: 0 }} />
          <input
            type="text"
            className="input"
            value={aiListPrompt}
            onChange={(e) => setAiListPrompt(e.target.value)}
            placeholder='AI Quick List: e.g. "South Indian breakfast for 4" or "Weekly high-protein prep"'
            style={{ flex: 1, minWidth: '220px', fontSize: '0.84rem', height: '36px' }}
          />
          <button
            type="submit"
            disabled={aiListLoading || !aiListPrompt.trim()}
            className="btn btn-primary btn-sm"
            style={{ whiteSpace: 'nowrap' }}
          >
            <Sparkles size={13} className={aiListLoading ? 'animate-spin' : ''} />
            <span>{aiListLoading ? 'Generating…' : 'AI Quick List'}</span>
          </button>
          {aiListStatus && (
            <div
              className={`alert ${aiListStatus.type === 'error' ? 'alert-error' : 'alert-success'}`}
              role={aiListStatus.type === 'error' ? 'alert' : 'status'}
              style={{ width: '100%', padding: '0.5rem 0.75rem', marginTop: '4px' }}
            >
              {aiListStatus.text}
            </div>
          )}
        </form>

        {/* Quick Add Bar */}
        <GroceryQuickAdd />

        {/* Category Filter & Search Chips */}
        <GroceryCategoryFilter />

      {/* Shopping Checklist Area */}
      {!hasAnyItemsInActiveList ? (
        <EmptyStateCard
          icon={<ShoppingCart size={22} />}
          message="Your shopping list is empty."
          actionLabel="Add Item"
          accentColor="#10b981"
          onAction={focusQuickAddItem}
        />
      ) : (
        <div style={{ display: 'flex', flexDirection: 'column', gap: '1.25rem' }}>
          {/* Pending / To Buy Section */}
          <div style={{ display: 'flex', flexDirection: 'column', gap: '0.5rem' }}>
            <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', paddingLeft: '4px' }}>
              <span className="tabular-nums" style={{ fontSize: '0.84rem', fontWeight: 700, color: 'var(--text-primary)', display: 'flex', alignItems: 'center', gap: '8px' }}>
                <span style={{ width: '8px', height: '8px', borderRadius: '50%', background: 'var(--warning)' }} /> To Buy ({filteredPendingItems.length})
              </span>
            </div>

            {filteredPendingItems.length === 0 ? (
              <EmptyStateCard
                compact
                icon={<ShoppingCart size={20} />}
                message="No pending grocery items in this filter."
                actionLabel="Add Item"
                accentColor="#10b981"
                onAction={focusQuickAddItem}
              />
            ) : (
              <div style={{ display: 'flex', flexDirection: 'column', gap: '0.5rem' }}>
                {filteredPendingItems.map((item) => (
                  <GroceryItemCard
                    key={item.id}
                    item={item}
                    onEdit={(it) => setEditingItem(it)}
                    onDelete={(it) => setDeletingItem(it)}
                  />
                ))}
              </div>
            )}
          </div>

          {/* Purchased Section (Collapsible) */}
          {filteredPurchasedItems.length > 0 && (
            <div
              style={{
                marginTop: '0.5rem',
                display: 'flex',
                flexDirection: 'column',
                gap: '0.5rem',
              }}
            >
              <button
                type="button"
                aria-expanded={showPurchasedSection}
                onClick={() => setShowPurchasedSection((v) => !v)}
                style={{
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'space-between',
                  background: 'transparent',
                  border: 'none',
                  padding: '0.35rem 0.5rem',
                  color: 'var(--success)',
                  fontSize: '0.82rem',
                  fontWeight: 700,
                  cursor: 'pointer',
                  textAlign: 'left',
                }}
              >
                <span className="tabular-nums" style={{ display: 'flex', alignItems: 'center', gap: '6px' }}>
                  <CheckCircle2 size={15} />
                  <span>Purchased Items ({filteredPurchasedItems.length})</span>
                </span>
                {showPurchasedSection ? <ChevronUp size={16} /> : <ChevronDown size={16} />}
              </button>

              {showPurchasedSection && (
                <div style={{ display: 'flex', flexDirection: 'column', gap: '0.5rem' }}>
                  {filteredPurchasedItems.map((item) => (
                    <GroceryItemCard
                      key={item.id}
                      item={item}
                      onEdit={(it) => setEditingItem(it)}
                      onDelete={(it) => setDeletingItem(it)}
                    />
                  ))}
                </div>
              )}
            </div>
          )}
        </div>
      )}
      </div>

      {/* Edit Item Modal */}
      <GroceryEditModal
        item={editingItem}
        isOpen={Boolean(editingItem)}
        onClose={() => setEditingItem(null)}
        onSave={(id, updates) => updateItem(id, updates)}
      />

      {/* Create / Rename Shopping List Modal */}
      <GroceryListModal
        isOpen={isCreateListModalOpen || Boolean(renamingList)}
        onClose={() => {
          setIsCreateListModalOpen(false);
          setRenamingList(null);
        }}
        listToRename={renamingList}
        onSave={(name, color) => {
          if (renamingList) {
            renameList(renamingList.id, name);
          } else {
            createList(name, color);
          }
        }}
      />

      {/* Delete Item Confirmation Modal */}
      {deletingItem && (
        <Modal
          isOpen={Boolean(deletingItem)}
          onClose={() => setDeletingItem(null)}
          title="Delete Grocery Item"
          maxWidth="420px"
        >
          <div style={{ display: 'flex', flexDirection: 'column', gap: '1rem' }}>
            <div style={{ display: 'flex', gap: '0.75rem', alignItems: 'flex-start' }}>
              <div
                style={{
                  width: '38px',
                  height: '38px',
                  borderRadius: 'var(--radius-md)',
                  background: 'var(--danger-soft)',
                  border: '1px solid var(--danger-border)',
                  color: 'var(--danger)',
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'center',
                  flexShrink: 0,
                }}
              >
                <AlertTriangle size={18} />
              </div>
              <div>
                <p style={{ margin: '0 0 0.35rem', fontSize: '0.92rem', fontWeight: 700, color: 'var(--text-primary)' }}>
                  Delete &quot;{deletingItem.name}&quot;?
                </p>
                <p style={{ margin: 0, fontSize: '0.82rem', color: 'var(--text-muted)' }}>
                  This will remove this item from your shopping list.
                </p>
              </div>
            </div>

            <div style={{ display: 'flex', justifyContent: 'flex-end', gap: '0.5rem', marginTop: '0.5rem' }}>
              <button type="button" className="btn btn-secondary" onClick={() => setDeletingItem(null)}>
                Cancel
              </button>
              <button type="button" className="btn btn-danger" onClick={handleConfirmDelete}>
                Delete
              </button>
            </div>
          </div>
        </Modal>
      )}
    </div>
  );
}

export default function GroceryPage() {
  return (
    <GroceryProvider>
      <GroceryContent />
    </GroceryProvider>
  );
}
