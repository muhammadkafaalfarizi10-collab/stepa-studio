export type NavView =
  | 'dashboard'
  | 'book'
  | 'bookings'
  | 'payments'
  | 'gallery'
  | 'chat'
  | 'ai'
  | 'reviews'
  | 'settings';

export type BookingStatus = 'pending' | 'confirmed' | 'completed' | 'cancelled';

export type PaymentStatus = 'unpaid' | 'dp_paid' | 'paid';

export type PaymentMethod = 'qris' | 'bank_transfer' | 'card' | 'studio';

export type PaymentPlan = 'full' | 'dp';

export interface StudioService {
  id: string;
  name: string;
  category: string;
  description: string;
  durationHours: number;
  price: number;
  capacity: string;
  includes: string[];
  imageUrl: string;
  accentLabel?: string;
  active?: boolean;
}

export interface AddOnItem {
  id: string;
  name: string;
  price: number;
  unit: string;
}

export interface GalleryItem {
  id: string;
  title: string;
  category: string;
  serviceId: string;
  caption: string;
  imageUrl: string;
  sourceLabel?: string;
}

export interface OperatingDay {
  dayIndex: number; // 0=Min, 1=Sen, ... 6=Sab
  dayName: string;
  isOpen: boolean;
  openTime: string;
  closeTime: string;
}

export interface StudioSettings {
  name: string;
  category: string;
  policy: string;
  address: string;
  cityShort: string;
  mapsUrl: string;
  whatsappDisplay: string;
  whatsappNumber: string;
  instagramHandle: string;
  instagramUrl: string;
  tiktokHandle: string;
  tiktokUrl: string;
  dpPercent: number;
  bankInfo: string;
  bankAccountNumber: string;
  bankAccountHolder: string;
  bookingNote: string;
  operatingHours: OperatingDay[];
}

export interface Booking {
  id: string;
  userId?: string;
  slotLockId?: string;
  code: string;
  serviceId: string;
  serviceName: string;
  customerName: string;
  customerPhone: string;
  customerEmail: string;
  date: string; // YYYY-MM-DD
  timeSlot: string; // e.g. "09:00"
  durationHours: number;
  guests: number;
  addOnIds: string[];
  addOnTotal: number;
  basePrice: number;
  totalPrice: number;
  paidAmount: number;
  paymentPlan: PaymentPlan;
  paymentMethod: PaymentMethod;
  paymentStatus: PaymentStatus;
  status: BookingStatus;
  source?: 'customer_web' | 'owner_panel';
  notes: string;
  createdAt: string;
}

export interface ChatMessage {
  id: string;
  senderId?: string;
  sender: 'customer' | 'studio';
  text: string;
  timestamp: string;
}

export interface ChatThread {
  id: string;
  userId?: string;
  customerName: string;
  customerPhone: string;
  bookingCode?: string;
  lastActivity: string;
  unreadCount: number;
  unreadForOwner?: number;
  unreadForCustomer?: number;
  messages: ChatMessage[];
}

export interface CustomerReview {
  id: string;
  customerName: string;
  role: string;
  serviceName: string;
  rating: number; // 1..5
  comment: string;
  date: string; // YYYY-MM-DD
  reply?: string;
  replyDate?: string;
  source?: 'Google Maps' | 'Studio';
}

export interface AssistantMessage {
  id: string;
  role: 'user' | 'assistant';
  content: string;
  timestamp: string;
  isError?: boolean;
}

export interface BookingDraftInput {
  serviceId: string;
  date: string;
  timeSlot: string;
  guests: number;
  addOnIds: string[];
  customerName: string;
  customerPhone: string;
  customerEmail: string;
  notes: string;
  paymentMethod: PaymentMethod;
  paymentPlan: PaymentPlan;
}

export interface ValidationResult {
  valid: boolean;
  errors: Record<string, string>;
}

export interface StudioKpis {
  totalRevenue: number;
  pendingRevenue: number;
  totalBookings: number;
  activeBookings: number;
  upcomingTodayCount: number;
  completedCount: number;
  averageRating: number;
  totalReviews: number;
}
