import { useEffect, useRef, useState } from 'react';
import { motion, AnimatePresence } from 'framer-motion';
import { format, formatDistanceToNow, isPast } from 'date-fns';
import {
  Calendar,
  Check,
  ChevronDown,
  ChevronUp,
  ClipboardList,
  Clock,
  Edit2,
  ExternalLink,
  FileUp,
  Hand,
  Image as ImageIcon,
  ImagePlus,
  Link2,
  Loader2,
  MapPin,
  Plus,
  Target,
  Trash2,
  Users,
} from 'lucide-react';
import { LCIcon } from '@/components/brand/LCIcon';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Progress } from '@/components/ui/progress';
import { Textarea } from '@/components/ui/textarea';
import { parseCalendarDate } from '@/lib/calendarDate';
import {
  buildLocationMapUrl,
  countRoleFilledSlots,
  groupPlanProgressPercent,
  resolveMoodboardItemType,
  type GroupBoardKind,
  type GroupChatBoardItem,
  type GroupChatDetails,
  type GroupChatRole,
  type GroupChatRoleRequest,
  type GroupParticipantLike,
} from '@/lib/groupChatPlan';
import { fallbackRoleStyle, resolveRoleStyle, type RoleStyle } from '@/lib/groupChatRoleStyles';
import { RolePill, RoleStylePicker } from '@/components/messages/RolePill';
import {
  CommandCenterInfoRow,
  CommandCenterSection,
  MoodboardTile,
  type MoodboardTileData,
} from '@/components/messages/CommandCenterPrimitives';

interface GroupChatPlanPanelProps {
  me: string | undefined;
  isOrganizer: boolean;
  canEdit: boolean;
  expanded: boolean;
  onToggleExpanded: () => void;
  people: Record<string, string>;
  participants: GroupParticipantLike[];
  details: GroupChatDetails | null;
  items: GroupChatBoardItem[];
  signedUrls: Record<string, string>;
  openRoles: GroupChatRole[];
  roleRequests: GroupChatRoleRequest[];
  roleStyles?: Map<string, RoleStyle>;
  pendingRoleCount: number;
  onOpenRoles: () => void;
  onSaveDetails: (patch: { event_date?: string | null; event_time?: string | null; notes?: string | null }) => void;
  savingDetails: boolean;
  onAddBoardItem: (row: { kind: GroupBoardKind; title: string; detail?: string | null; map_url?: string | null }) => void;
  onUploadMoodboard: (file: File, caption?: string, forceType?: 'image' | 'file') => void;
  onAddMoodboardLink: (url: string, title?: string) => void;
  uploadingPhoto: boolean;
  onUpdateItem: (
    id: string,
    patch: Partial<{ done: boolean; title: string; detail: string | null; claimed_by: string | null; claim_status: 'none' | 'pending' | 'approved' }>,
  ) => void;
  onDeleteItem: (id: string) => void;
  onCreateRole: (input: { role_name: string; description?: string | null; slots_available?: number; style?: RoleStyle }) => void;
  onDeleteRole: (roleId: string) => void;
  onApplyForRole: (roleId: string) => void;
  onCancelRoleRequest: (requestId: string) => void;
  onReviewRoleRequest: (requestId: string, approve: boolean, style?: RoleStyle | null) => void;
  busy: boolean;
}

export function GroupChatPlanPanel({
  me,
  isOrganizer,
  canEdit,
  expanded,
  onToggleExpanded,
  people,
  participants,
  details,
  items,
  signedUrls,
  openRoles,
  roleRequests,
  roleStyles,
  pendingRoleCount,
  onOpenRoles,
  onSaveDetails,
  savingDetails,
  onAddBoardItem,
  onUploadMoodboard,
  onAddMoodboardLink,
  uploadingPhoto,
  onUpdateItem,
  onDeleteItem,
  onCreateRole,
  onDeleteRole,
  onApplyForRole,
  onCancelRoleRequest,
  onReviewRoleRequest,
  busy,
}: GroupChatPlanPanelProps) {
  const [showAllMoodboard, setShowAllMoodboard] = useState(false);
  const [moodMode, setMoodMode] = useState<'none' | 'photo' | 'file' | 'link'>('none');
  const [caption, setCaption] = useState('');
  const [linkUrl, setLinkUrl] = useState('');
  const [linkTitle, setLinkTitle] = useState('');
  const photoRef = useRef<HTMLInputElement>(null);
  const fileRef = useRef<HTMLInputElement>(null);

  // Vision / Timeline editing
  const [editingVision, setEditingVision] = useState(false);
  const [editingTimeline, setEditingTimeline] = useState(false);
  const [eventDate, setEventDate] = useState(details?.event_date || '');
  const [eventTime, setEventTime] = useState(details?.event_time || '');
  const [notes, setNotes] = useState(details?.notes || '');

  // Checklist add
  const [addingTask, setAddingTask] = useState(false);
  const [taskTitle, setTaskTitle] = useState('');
  const [taskDetail, setTaskDetail] = useState('');

  // Location add
  const [addingLocation, setAddingLocation] = useState(false);
  const [locName, setLocName] = useState('');
  const [locAddress, setLocAddress] = useState('');
  const [locUrl, setLocUrl] = useState('');

  // Roles add & review
  const [addingRole, setAddingRole] = useState(false);
  const [roleName, setRoleName] = useState('');
  const [roleSlots, setRoleSlots] = useState('1');
  const [roleDesc, setRoleDesc] = useState('');
  const [roleStyle, setRoleStyle] = useState<RoleStyle>('purple');
  const [approveStyle, setApproveStyle] = useState<Record<string, RoleStyle>>({});

  useEffect(() => {
    setEventDate(details?.event_date || '');
    setEventTime(details?.event_time || '');
    setNotes(details?.notes || '');
  }, [details?.event_date, details?.event_time, details?.notes]);

  const moodboard = items.filter((i) => i.kind === 'moodboard');
  const visibleMoodboard = showAllMoodboard ? moodboard : moodboard.slice(0, 6);
  const checklist = items.filter((i) => i.kind === 'checklist');
  const locations = items.filter((i) => i.kind === 'location');
  const progressPct = groupPlanProgressPercent(items);

  const pendingRequests = roleRequests.filter((r) => r.status === 'pending');
  const myPendingRequest = pendingRequests.find((r) => r.user_id === me) || null;
  const myCurrentRole = participants.find((p) => p.user_id === me)?.project_role_name || null;

  const filledRolesTotal = openRoles.reduce((sum, r) => sum + countRoleFilledSlots(r.role_name, participants), 0);
  const totalSlots = openRoles.reduce((sum, r) => sum + r.slots_available, 0);

  const countdownText = (() => {
    if (!details?.event_date) return null;
    const d = parseCalendarDate(details.event_date);
    if (Number.isNaN(d.getTime())) return null;
    if (isPast(d)) return 'Today / Past';
    return formatDistanceToNow(d, { addSuffix: false }) + ' left';
  })();

  const formattedEventDate = (() => {
    if (!details?.event_date) return null;
    const d = parseCalendarDate(details.event_date);
    if (Number.isNaN(d.getTime())) return details.event_date;
    return format(d, 'MMM d, yyyy');
  })();

  const toMoodboardTile = (item: GroupChatBoardItem): MoodboardTileData => {
    const resolvedType = resolveMoodboardItemType(item);
    const privateUrl = item.file_path ? signedUrls[item.file_path] || null : null;
    const url = resolvedType === 'link' ? item.link_url || null : privateUrl || item.image_url || null;
    return {
      id: item.id,
      title: item.title,
      kind: resolvedType === 'link' ? 'link' : resolvedType === 'file' ? 'file' : 'image',
      url,
      fileName: item.file_name,
      fileSize: item.file_size,
      isPrivate: !!item.file_path,
    };
  };

  const handleSaveDetails = (closeAfter: 'vision' | 'timeline') => {
    onSaveDetails({
      event_date: eventDate || null,
      event_time: eventTime.trim() || null,
      notes: notes.trim() || null,
    });
    if (closeAfter === 'vision') setEditingVision(false);
    if (closeAfter === 'timeline') setEditingTimeline(false);
  };

  const handleAddRole = (e: React.FormEvent) => {
    e.preventDefault();
    if (!roleName.trim()) return;
    const slots = Math.max(1, Math.min(50, parseInt(roleSlots, 10) || 1));
    onCreateRole({
      role_name: roleName.trim(),
      description: roleDesc.trim() || null,
      slots_available: slots,
      style: roleStyle,
    });
    setRoleName('');
    setRoleDesc('');
    setRoleSlots('1');
    setAddingRole(false);
  };

  const handleAddLink = (e: React.FormEvent) => {
    e.preventDefault();
    if (!linkUrl.trim()) return;
    onAddMoodboardLink(linkUrl.trim(), linkTitle.trim() || undefined);
    setLinkUrl('');
    setLinkTitle('');
    setMoodMode('none');
  };

  return (
    <div className="border-b border-border/50 bg-card/30" data-testid="group-plan-panel">
      {/* Collapsible Header Bar — matches Project Command Center */}
      <button
        type="button"
        data-testid="group-command-center-toggle"
        onClick={onToggleExpanded}
        className="w-full flex items-center justify-between px-4 py-3 hover:bg-muted/20 transition-colors"
      >
        <div className="flex items-center gap-2.5 min-w-0">
          <LCIcon className="w-4 h-4 text-primary shrink-0" />
          <span className="font-semibold text-sm text-foreground leading-tight">Group Command Center</span>
          {(countdownText || (isOrganizer && pendingRoleCount > 0)) && (
            <div className="flex flex-col items-start gap-0.5 shrink-0">
              {countdownText && (
                <Badge variant="outline" className="text-[10px] px-1.5 shrink-0">
                  <Clock className="w-3 h-3 mr-1" />
                  {countdownText}
                </Badge>
              )}
              {isOrganizer && pendingRoleCount > 0 && (
                <Badge variant="secondary" className="text-[10px] px-1.5 shrink-0">
                  {pendingRoleCount} pending
                </Badge>
              )}
            </div>
          )}
        </div>
        {expanded ? (
          <ChevronUp className="w-4 h-4 text-muted-foreground shrink-0" />
        ) : (
          <ChevronDown className="w-4 h-4 text-muted-foreground shrink-0" />
        )}
      </button>

      {/* Expandable Stacked Sections — matches Project Command Center */}
      <AnimatePresence initial={false}>
        {expanded && (
          <motion.div
            initial={{ height: 0, opacity: 0 }}
            animate={{ height: 'auto', opacity: 1 }}
            exit={{ height: 0, opacity: 0 }}
            transition={{ duration: 0.2 }}
            className="overflow-hidden"
          >
            <div className="px-4 pb-4 space-y-4 max-h-[55vh] overflow-y-auto" data-testid="group-command-center-body">
              {/* 1. Vision / Notes */}
              {(details?.notes || canEdit) && (
                <CommandCenterSection
                  icon={<Target className="w-4 h-4 text-primary shrink-0" />}
                  title="Vision"
                  action={
                    canEdit ? (
                      <Button
                        type="button"
                        variant="ghost"
                        size="icon"
                        className="w-6 h-6"
                        aria-label="Edit vision"
                        onClick={() => setEditingVision((v) => !v)}
                      >
                        <Edit2 className="w-3 h-3" />
                      </Button>
                    ) : undefined
                  }
                >
                  {editingVision ? (
                    <div className="space-y-2">
                      <Textarea
                        value={notes}
                        onChange={(e) => setNotes(e.target.value)}
                        rows={2}
                        maxLength={2000}
                        placeholder="Vision, dress code, call time, or vibe for this group..."
                        className="text-xs"
                      />
                      <div className="flex gap-2">
                        <Button
                          type="button"
                          size="sm"
                          className="h-7 text-xs"
                          disabled={savingDetails}
                          onClick={() => handleSaveDetails('vision')}
                        >
                          {savingDetails ? 'Saving…' : 'Save'}
                        </Button>
                        <Button
                          type="button"
                          size="sm"
                          variant="ghost"
                          className="h-7 text-xs"
                          onClick={() => setEditingVision(false)}
                        >
                          Cancel
                        </Button>
                      </div>
                    </div>
                  ) : details?.notes ? (
                    <p className="text-sm text-muted-foreground leading-relaxed">{details.notes}</p>
                  ) : (
                    <button
                      type="button"
                      className="text-xs text-muted-foreground/80 hover:text-foreground italic"
                      onClick={() => setEditingVision(true)}
                    >
                      + Add a vision or brief for the group
                    </button>
                  )}
                </CommandCenterSection>
              )}

              {/* 2. Checklist Progress */}
              {progressPct !== null && (
                <div className="flex items-center gap-3">
                  <Progress value={progressPct} className="flex-1 h-2" />
                  <span className="text-xs text-muted-foreground font-medium">{progressPct}%</span>
                </div>
              )}

              {/* 3. Moodboard (Images, Private Files & Links — 3-col grid) */}
              <CommandCenterSection
                icon={<ImageIcon className="w-4 h-4 text-primary shrink-0" />}
                title={`Moodboard (${moodboard.length})`}
              >
                {moodboard.length > 0 ? (
                  <>
                    <div className="grid grid-cols-3 gap-2" data-testid="group-moodboard-grid">
                      {visibleMoodboard.map((item) => (
                        <MoodboardTile
                          key={item.id}
                          item={toMoodboardTile(item)}
                          canDelete={isOrganizer || item.created_by === me}
                          onDelete={() => onDeleteItem(item.id)}
                        />
                      ))}
                    </div>
                    {moodboard.length > 6 && !showAllMoodboard && (
                      <Button
                        type="button"
                        variant="ghost"
                        size="sm"
                        className="mt-2 w-full text-xs text-muted-foreground"
                        onClick={() => setShowAllMoodboard(true)}
                      >
                        View all {moodboard.length} items
                      </Button>
                    )}
                  </>
                ) : (
                  <p className="text-xs text-muted-foreground">Add reference photos, call sheets, PDFs, or links.</p>
                )}

                {canEdit && (
                  <div className="mt-2.5 space-y-2">
                    <input
                      ref={photoRef}
                      type="file"
                      accept="image/*"
                      className="hidden"
                      data-testid="moodboard-photo-input"
                      onChange={(e) => {
                        const file = e.target.files?.[0];
                        if (file) {
                          onUploadMoodboard(file, caption, 'image');
                          setCaption('');
                          setMoodMode('none');
                        }
                        e.target.value = '';
                      }}
                    />
                    <input
                      ref={fileRef}
                      type="file"
                      className="hidden"
                      data-testid="moodboard-file-input"
                      onChange={(e) => {
                        const file = e.target.files?.[0];
                        if (file) {
                          onUploadMoodboard(file, caption, 'file');
                          setCaption('');
                          setMoodMode('none');
                        }
                        e.target.value = '';
                      }}
                    />

                    <div className="flex flex-wrap items-center gap-1.5">
                      <Button
                        type="button"
                        variant={moodMode === 'photo' ? 'secondary' : 'outline'}
                        size="sm"
                        className="gc-press h-7 rounded-full px-2.5 text-[11px]"
                        disabled={uploadingPhoto}
                        data-testid="moodboard-add-photo-btn"
                        onClick={() => setMoodMode((m) => (m === 'photo' ? 'none' : 'photo'))}
                      >
                        {uploadingPhoto && moodMode === 'photo' ? (
                          <Loader2 className="mr-1 h-3 w-3 animate-spin" />
                        ) : (
                          <ImagePlus className="mr-1 h-3 w-3" />
                        )}
                        Photo
                      </Button>
                      <Button
                        type="button"
                        variant={moodMode === 'file' ? 'secondary' : 'outline'}
                        size="sm"
                        className="gc-press h-7 rounded-full px-2.5 text-[11px]"
                        disabled={uploadingPhoto}
                        data-testid="moodboard-add-file-btn"
                        onClick={() => setMoodMode((m) => (m === 'file' ? 'none' : 'file'))}
                      >
                        {uploadingPhoto && moodMode === 'file' ? (
                          <Loader2 className="mr-1 h-3 w-3 animate-spin" />
                        ) : (
                          <FileUp className="mr-1 h-3 w-3" />
                        )}
                        File
                      </Button>
                      <Button
                        type="button"
                        variant={moodMode === 'link' ? 'secondary' : 'outline'}
                        size="sm"
                        className="gc-press h-7 rounded-full px-2.5 text-[11px]"
                        data-testid="moodboard-add-link-btn"
                        onClick={() => setMoodMode((m) => (m === 'link' ? 'none' : 'link'))}
                      >
                        <Link2 className="mr-1 h-3 w-3" />
                        Link
                      </Button>
                    </div>

                    {(moodMode === 'photo' || moodMode === 'file') && (
                      <div className="flex items-center gap-2">
                        <Input
                          value={caption}
                          onChange={(e) => setCaption(e.target.value)}
                          placeholder={moodMode === 'photo' ? 'Optional caption' : 'Optional file title'}
                          maxLength={140}
                          className="h-8 flex-1 text-xs"
                        />
                        <Button
                          type="button"
                          size="sm"
                          className="gc-press h-8 shrink-0 text-xs"
                          disabled={uploadingPhoto}
                          onClick={() => (moodMode === 'photo' ? photoRef.current?.click() : fileRef.current?.click())}
                        >
                          {uploadingPhoto ? 'Uploading…' : moodMode === 'photo' ? 'Choose photo' : 'Choose file'}
                        </Button>
                      </div>
                    )}

                    {moodMode === 'link' && (
                      <form onSubmit={handleAddLink} className="space-y-1.5 rounded-lg border border-border/60 bg-muted/20 p-2">
                        <Input
                          value={linkUrl}
                          onChange={(e) => setLinkUrl(e.target.value)}
                          placeholder="https://..."
                          type="url"
                          required
                          data-testid="moodboard-link-url"
                          className="h-8 text-xs"
                        />
                        <div className="flex items-center gap-2">
                          <Input
                            value={linkTitle}
                            onChange={(e) => setLinkTitle(e.target.value)}
                            placeholder="Title (optional)"
                            maxLength={140}
                            data-testid="moodboard-link-title"
                            className="h-8 flex-1 text-xs"
                          />
                          <Button
                            type="submit"
                            size="sm"
                            className="gc-press h-8 shrink-0 text-xs"
                            disabled={busy || !linkUrl.trim()}
                            data-testid="moodboard-link-save"
                          >
                            Add link
                          </Button>
                        </div>
                      </form>
                    )}
                  </div>
                )}
              </CommandCenterSection>

              {/* 4. Checklist — matches ProjectChecklist style */}
              <CommandCenterSection
                icon={<ClipboardList className="w-4 h-4 text-primary shrink-0" />}
                title="Checklist"
              >
                <div className="space-y-1.5">
                  {checklist.length === 0 ? (
                    <p className="text-xs italic text-muted-foreground">No items yet</p>
                  ) : (
                    checklist.map((item) => {
                      const claimerName = item.claimed_by ? people[item.claimed_by] || 'Member' : null;
                      const isPendingClaim = item.claim_status === 'pending' && !!item.claimed_by;
                      const isApprovedClaim = item.claim_status === 'approved' && !!item.claimed_by;
                      const statusLabel = item.done
                        ? 'completed'
                        : isApprovedClaim
                          ? 'claimed'
                          : isPendingClaim
                            ? 'pending'
                            : 'unclaimed';
                      const statusClass = item.done
                        ? 'bg-emerald-500/20 text-emerald-400'
                        : isApprovedClaim || isPendingClaim
                          ? 'bg-amber-500/20 text-amber-400'
                          : 'bg-muted text-muted-foreground';

                      return (
                        <div key={item.id} className="flex items-center gap-2 text-sm py-0.5">
                          <button
                            type="button"
                            disabled={!canEdit || busy}
                            onClick={() => onUpdateItem(item.id, { done: !item.done })}
                            className={`shrink-0 rounded-full px-2 py-0.5 text-[10px] font-medium ${statusClass}`}
                            aria-label={item.done ? `Mark ${item.title} not done` : `Mark ${item.title} completed`}
                          >
                            {statusLabel}
                          </button>
                          <div className="min-w-0 flex-1">
                            <p className={`text-sm truncate ${item.done ? 'line-through text-muted-foreground' : 'text-foreground'}`}>
                              {item.title}
                            </p>
                            {claimerName && (
                              <p className="text-[11px] text-muted-foreground truncate">
                                {isPendingClaim ? `${claimerName} requested` : claimerName}
                              </p>
                            )}
                          </div>
                          {canEdit && !item.claimed_by && !item.done && me && (
                            <Button
                              type="button"
                              size="icon"
                              variant="ghost"
                              className="h-6 w-6 shrink-0 text-muted-foreground hover:text-primary"
                              aria-label={`Claim ${item.title}`}
                              disabled={busy}
                              onClick={() =>
                                onUpdateItem(item.id, {
                                  claimed_by: me,
                                  claim_status: isOrganizer ? 'approved' : 'pending',
                                })
                              }
                            >
                              <Hand className="h-3.5 w-3.5" />
                            </Button>
                          )}
                          {isOrganizer && isPendingClaim && (
                            <Button
                              type="button"
                              size="icon"
                              variant="ghost"
                              className="h-6 w-6 shrink-0 text-emerald-400"
                              aria-label="Approve claim"
                              disabled={busy}
                              onClick={() => onUpdateItem(item.id, { claim_status: 'approved' })}
                            >
                              <Check className="h-3.5 w-3.5" />
                            </Button>
                          )}
                          {(isOrganizer || item.created_by === me) && (
                            <button
                              type="button"
                              aria-label={`Delete ${item.title}`}
                              className="text-muted-foreground hover:text-destructive shrink-0"
                              onClick={() => onDeleteItem(item.id)}
                            >
                              <Trash2 className="h-3.5 w-3.5" />
                            </button>
                          )}
                        </div>
                      );
                    })
                  )}

                  {canEdit &&
                    (addingTask ? (
                      <form
                        onSubmit={(e) => {
                          e.preventDefault();
                          if (!taskTitle.trim()) return;
                          onAddBoardItem({ kind: 'checklist', title: taskTitle.trim(), detail: taskDetail.trim() || null });
                          setTaskTitle('');
                          setTaskDetail('');
                          setAddingTask(false);
                        }}
                        className="space-y-1.5 rounded-lg bg-muted/20 p-2 mt-1"
                      >
                        <Input
                          value={taskTitle}
                          onChange={(e) => setTaskTitle(e.target.value)}
                          placeholder="Checklist item"
                          maxLength={160}
                          className="h-8 text-xs"
                        />
                        <div className="flex gap-2">
                          <Input
                            value={taskDetail}
                            onChange={(e) => setTaskDetail(e.target.value)}
                            placeholder="Note (optional)"
                            maxLength={300}
                            className="h-8 flex-1 text-xs"
                          />
                          <Button type="submit" size="sm" className="h-8 text-xs" disabled={busy || !taskTitle.trim()}>
                            Add
                          </Button>
                        </div>
                      </form>
                    ) : (
                      <Button
                        type="button"
                        variant="ghost"
                        size="sm"
                        className="w-full text-xs text-muted-foreground hover:text-foreground mt-1 h-7"
                        onClick={() => setAddingTask(true)}
                      >
                        <Plus className="w-3.5 h-3.5 mr-1" /> Add Item
                      </Button>
                    ))}
                </div>
              </CommandCenterSection>

              {/* 5. Locations (InfoRow style matching ProjectCommandCenter Venue) */}
              {(locations.length > 0 || canEdit) && (
                <div className="space-y-1.5">
                  {locations.map((loc) => {
                    const href = buildLocationMapUrl(loc.title, loc.detail, loc.map_url);
                    return (
                      <div key={loc.id} className="flex items-start justify-between gap-2">
                        <CommandCenterInfoRow
                          icon={<MapPin className="w-3.5 h-3.5" />}
                          label="Location"
                          value={
                            <span>
                              {loc.title}
                              {loc.detail ? <span className="text-muted-foreground"> — {loc.detail}</span> : null}
                              {href && (
                                <a
                                  href={href}
                                  target="_blank"
                                  rel="noopener noreferrer"
                                  className="ml-1.5 inline-flex items-center text-xs text-primary hover:underline"
                                >
                                  Map <ExternalLink className="ml-0.5 h-3 w-3" />
                                </a>
                              )}
                            </span>
                          }
                        />
                        {(isOrganizer || loc.created_by === me) && (
                          <button
                            type="button"
                            aria-label={`Delete ${loc.title}`}
                            className="text-muted-foreground hover:text-destructive shrink-0 mt-0.5"
                            onClick={() => onDeleteItem(loc.id)}
                          >
                            <Trash2 className="h-3.5 w-3.5" />
                          </button>
                        )}
                      </div>
                    );
                  })}

                  {canEdit &&
                    (addingLocation ? (
                      <form
                        onSubmit={(e) => {
                          e.preventDefault();
                          if (!locName.trim()) return;
                          onAddBoardItem({
                            kind: 'location',
                            title: locName.trim(),
                            detail: locAddress.trim() || null,
                            map_url: locUrl.trim() || null,
                          });
                          setLocName('');
                          setLocAddress('');
                          setLocUrl('');
                          setAddingLocation(false);
                        }}
                        className="space-y-1.5 rounded-lg bg-muted/20 p-2"
                      >
                        <Input
                          value={locName}
                          onChange={(e) => setLocName(e.target.value)}
                          placeholder="Place name (e.g. Studio B)"
                          maxLength={160}
                          className="h-8 text-xs"
                        />
                        <Input
                          value={locAddress}
                          onChange={(e) => setLocAddress(e.target.value)}
                          placeholder="Address or parking notes (optional)"
                          maxLength={400}
                          className="h-8 text-xs"
                        />
                        <div className="flex gap-2">
                          <Input
                            value={locUrl}
                            onChange={(e) => setLocUrl(e.target.value)}
                            placeholder="Map link (optional)"
                            maxLength={500}
                            className="h-8 flex-1 text-xs"
                          />
                          <Button type="submit" size="sm" className="h-8 text-xs" disabled={busy || !locName.trim()}>
                            Add
                          </Button>
                        </div>
                      </form>
                    ) : (
                      <button
                        type="button"
                        className="inline-flex items-center gap-1 text-xs text-muted-foreground hover:text-foreground"
                        onClick={() => setAddingLocation(true)}
                      >
                        <MapPin className="w-3.5 h-3.5" /> + Add location
                      </button>
                    ))}
                </div>
              )}

              {/* 6. Timeline */}
              {(details?.event_date || details?.event_time || canEdit) && (
                <CommandCenterSection
                  icon={<Calendar className="w-4 h-4 text-primary shrink-0" />}
                  title="Timeline"
                  action={
                    canEdit ? (
                      <Button
                        type="button"
                        variant="ghost"
                        size="icon"
                        className="w-6 h-6"
                        aria-label="Edit timeline"
                        onClick={() => setEditingTimeline((v) => !v)}
                      >
                        <Edit2 className="w-3 h-3" />
                      </Button>
                    ) : undefined
                  }
                >
                  {editingTimeline ? (
                    <div className="space-y-2">
                      <div className="flex gap-2">
                        <Input
                          type="date"
                          value={eventDate}
                          onChange={(e) => setEventDate(e.target.value)}
                          className="h-8 text-xs flex-1"
                        />
                        <Input
                          value={eventTime}
                          onChange={(e) => setEventTime(e.target.value)}
                          placeholder="e.g. 6:30 PM"
                          maxLength={80}
                          className="h-8 text-xs flex-1"
                        />
                      </div>
                      <Button
                        type="button"
                        size="sm"
                        className="h-7 text-xs"
                        disabled={savingDetails}
                        onClick={() => handleSaveDetails('timeline')}
                      >
                        {savingDetails ? 'Saving…' : 'Save'}
                      </Button>
                    </div>
                  ) : (
                    <p className="text-sm text-muted-foreground">
                      {[formattedEventDate, details?.event_time].filter(Boolean).join(' · ') || 'Add date & time'}
                    </p>
                  )}
                </CommandCenterSection>
              )}

              {/* 7. Roles (Organizer-defined open roles + Apply + Approve/Decline) */}
              <CommandCenterSection
                icon={<Users className="w-4 h-4 text-primary shrink-0" />}
                title={
                  openRoles.length > 0
                    ? `Roles (${filledRolesTotal}/${totalSlots} filled)`
                    : 'Roles'
                }
                action={
                  isOrganizer ? (
                    <Button
                      type="button"
                      variant="ghost"
                      size="icon"
                      className="w-6 h-6"
                      aria-label="Add role"
                      data-testid="group-add-role-btn"
                      onClick={() => setAddingRole((v) => !v)}
                    >
                      <Plus className="w-3.5 h-3.5" />
                    </Button>
                  ) : undefined
                }
              >
                <div className="space-y-2" data-testid="group-roles-section">
                  {/* Organizer inline Add Role form */}
                  {isOrganizer && addingRole && (
                    <form
                      onSubmit={handleAddRole}
                      className="space-y-2 rounded-lg border border-border/60 bg-muted/20 p-2.5"
                      data-testid="group-add-role-form"
                    >
                      <div className="flex gap-2">
                        <Input
                          value={roleName}
                          onChange={(e) => setRoleName(e.target.value)}
                          placeholder="Role name (e.g. Sound Designer)"
                          maxLength={40}
                          required
                          data-testid="group-role-name-input"
                          className="h-8 flex-1 text-xs"
                        />
                        <Input
                          type="number"
                          min={1}
                          max={50}
                          value={roleSlots}
                          onChange={(e) => setRoleSlots(e.target.value)}
                          aria-label="Slots"
                          data-testid="group-role-slots-input"
                          className="h-8 w-16 text-xs text-center"
                        />
                      </div>
                      <Input
                        value={roleDesc}
                        onChange={(e) => setRoleDesc(e.target.value)}
                        placeholder="Description (optional)"
                        maxLength={300}
                        data-testid="group-role-desc-input"
                        className="h-8 text-xs"
                      />
                      <RoleStylePicker
                        value={roleStyle}
                        onChange={setRoleStyle}
                        label="Role badge style"
                        idPrefix="new-role"
                      />
                      <div className="flex gap-2">
                        <Button
                          type="submit"
                          size="sm"
                          className="gc-press h-7 text-xs"
                          disabled={busy || !roleName.trim()}
                          data-testid="group-role-submit-btn"
                        >
                          Add role
                        </Button>
                        <Button
                          type="button"
                          size="sm"
                          variant="ghost"
                          className="h-7 text-xs"
                          onClick={() => setAddingRole(false)}
                        >
                          Cancel
                        </Button>
                      </div>
                    </form>
                  )}

                  {/* Open roles list */}
                  {openRoles.length === 0 ? (
                    <div className="flex items-center justify-between gap-2">
                      <p className="text-xs text-muted-foreground">
                        {isOrganizer
                          ? 'Create roles so members can apply and wear their role in chat.'
                          : 'No open roles listed yet.'}
                      </p>
                      <Button
                        type="button"
                        variant="outline"
                        size="sm"
                        className="gc-press h-7 shrink-0 text-[11px]"
                        onClick={onOpenRoles}
                      >
                        Members
                      </Button>
                    </div>
                  ) : (
                    openRoles.map((role) => {
                      const filled = countRoleFilledSlots(role.role_name, participants);
                      const isFull = filled >= role.slots_available;
                      const isMyRole =
                        !!myCurrentRole && myCurrentRole.trim().toLowerCase() === role.role_name.trim().toLowerCase();
                      const isMyPending =
                        myPendingRequest?.role_id === role.id ||
                        myPendingRequest?.role_title.trim().toLowerCase() === role.role_name.trim().toLowerCase();
                      const look = resolveRoleStyle(role.role_name, roleStyles) || role.style;

                      return (
                        <div
                          key={role.id}
                          data-testid={`open-role-${role.id}`}
                          className="flex items-start justify-between gap-2 rounded-lg border border-border/40 bg-background/40 px-2.5 py-2"
                        >
                          <div className="min-w-0 flex-1">
                            <div className="flex flex-wrap items-center gap-1.5">
                              <RolePill look={look} className="gc-press-soft">
                                {role.role_name}
                              </RolePill>
                              <Badge
                                variant={isFull ? 'default' : 'outline'}
                                className="text-[10px] shrink-0"
                              >
                                {filled}/{role.slots_available}
                              </Badge>
                            </div>
                            {role.description && (
                              <p className="mt-1 text-xs text-muted-foreground leading-snug">{role.description}</p>
                            )}
                          </div>

                          <div className="flex items-center gap-1 shrink-0">
                            {isMyRole ? (
                              <Badge variant="secondary" className="text-[10px]">
                                Your role
                              </Badge>
                            ) : isMyPending && myPendingRequest ? (
                              <Button
                                type="button"
                                size="sm"
                                variant="outline"
                                className="gc-press h-7 px-2 text-[11px]"
                                disabled={busy}
                                data-testid={`cancel-role-${role.id}`}
                                onClick={() => onCancelRoleRequest(myPendingRequest.id)}
                              >
                                Pending · Cancel
                              </Button>
                            ) : !isFull && canEdit ? (
                              <Button
                                type="button"
                                size="sm"
                                variant="secondary"
                                className="gc-press h-7 px-2.5 text-[11px]"
                                disabled={busy}
                                data-testid={`apply-role-${role.id}`}
                                onClick={() => onApplyForRole(role.id)}
                              >
                                Apply
                              </Button>
                            ) : (
                              <Badge variant="outline" className="text-[10px]">
                                Filled
                              </Badge>
                            )}

                            {isOrganizer && (
                              <button
                                type="button"
                                aria-label={`Delete role ${role.role_name}`}
                                className="p-1 text-muted-foreground hover:text-destructive"
                                onClick={() => onDeleteRole(role.id)}
                              >
                                <Trash2 className="h-3.5 w-3.5" />
                              </button>
                            )}
                          </div>
                        </div>
                      );
                    })
                  )}

                  {/* Organizer Pending Applications inline */}
                  {isOrganizer && pendingRequests.length > 0 && (
                    <div
                      className="mt-2 space-y-2 rounded-lg border border-primary/30 bg-primary/5 p-2.5"
                      data-testid="group-pending-applications"
                    >
                      <p className="text-[10px] font-semibold uppercase tracking-wider text-muted-foreground">
                        Pending applications ({pendingRequests.length})
                      </p>
                      {pendingRequests.map((req) => {
                        const applicant = people[req.user_id] || 'Member';
                        const matchedRole = openRoles.find((r) => r.id === req.role_id);
                        const pickedStyle =
                          approveStyle[req.id] ??
                          matchedRole?.style ??
                          roleStyles?.get(req.role_title.trim().toLowerCase()) ??
                          fallbackRoleStyle(req.role_title);
                        return (
                          <div key={req.id} className="space-y-1.5 border-t border-border/40 pt-2 first:border-t-0 first:pt-0">
                            <div className="flex items-center justify-between gap-2 text-xs">
                              <span className="font-medium text-foreground truncate">{applicant}</span>
                              <RolePill look={pickedStyle}>{req.role_title}</RolePill>
                            </div>
                            <RoleStylePicker
                              value={pickedStyle}
                              onChange={(s) => setApproveStyle((prev) => ({ ...prev, [req.id]: s }))}
                              label={`Role style for ${applicant}`}
                              idPrefix={`cc-req-${req.id}`}
                            />
                            <div className="flex items-center gap-2">
                              <Button
                                type="button"
                                size="sm"
                                className="gc-press h-7 text-xs"
                                disabled={busy}
                                data-testid={`cc-approve-role-${req.id}`}
                                onClick={() => onReviewRoleRequest(req.id, true, pickedStyle)}
                              >
                                Approve
                              </Button>
                              <Button
                                type="button"
                                size="sm"
                                variant="ghost"
                                className="h-7 text-xs text-muted-foreground"
                                disabled={busy}
                                data-testid={`cc-decline-role-${req.id}`}
                                onClick={() => onReviewRoleRequest(req.id, false)}
                              >
                                Decline
                              </Button>
                            </div>
                          </div>
                        );
                      })}
                    </div>
                  )}
                </div>
              </CommandCenterSection>
            </div>
          </motion.div>
        )}
      </AnimatePresence>
    </div>
  );
}
