export type TableStatus = 'available' | 'occupied' | 'bill_requested';
export type StaffRole = 'admin' | 'kitchen' | 'waiter';
export type OrderStatus = 'pending' | 'preparing' | 'ready' | 'served' | 'cancelled';
export type PaymentStatus = 'unpaid' | 'paid';
export type ServiceRequestType = 'call_waiter' | 'request_bill';
export type ServiceRequestStatus = 'open' | 'resolved';

export interface Restaurant {
  id: string;
  name: string;
  address: string | null;
  phone: string | null;
  tax_percent: number;
  currency: string;
  daily_pin?: string | null;
}

export interface RestaurantTable {
  id: string;
  restaurant_id: string;
  table_number: string;
  access_token: string;
  capacity: number;
  status: TableStatus;
}

export interface Category {
  id: string;
  restaurant_id: string;
  name: string;
  sort_order: number;
  is_active: boolean;
}

export interface MenuItem {
  id: string;
  category_id: string;
  name: string;
  description: string | null;
  price: number;
  is_veg: boolean;
  is_available: boolean;
  prep_time_mins: number;
  image_url: string | null;
}

export interface StaffUser {
  id: string;
  restaurant_id: string;
  full_name: string;
  email: string;
  role: StaffRole;
  is_active: boolean;
}

export interface OrderItem {
  id: string;
  order_id: string;
  menu_item_id: string | null;
  item_name: string;
  quantity: number;
  unit_price: number;
  item_notes: string | null;
}

export interface Order {
  id: string;
  order_number: number;
  table_id: string;
  table_number: string;
  status: OrderStatus;
  subtotal: number;
  tax_amount: number;
  total_amount: number;
  payment_status: PaymentStatus;
  customer_notes: string | null;
  created_at: string;
  updated_at: string;
  order_items?: OrderItem[];
}

export interface ServiceRequest {
  id: string;
  table_id: string;
  table_number: string;
  type: ServiceRequestType;
  status: ServiceRequestStatus;
  created_at: string;
}
