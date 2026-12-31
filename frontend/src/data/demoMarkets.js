export const demoMarkets = [
  { id: 'pune', name: 'Pune', district: 'Pune', state: 'Maharashtra', pricePerKg: 55, expenses: { sorting: 650, packaging: 1200, transportation: 800, loading: 150, unloading: 100, marketCharges: 100, other: 0 }, reportAgeDays: 1 },
  { id: 'kolhapur', name: 'Kolhapur', district: 'Kolhapur', state: 'Maharashtra', pricePerKg: 59, expenses: { sorting: 900, packaging: 1600, transportation: 1900, loading: 250, unloading: 200, marketCharges: 150, other: 0 }, reportAgeDays: 1 },
  { id: 'nagpur', name: 'Nagpur', district: 'Nagpur', state: 'Maharashtra', pricePerKg: 61, expenses: { sorting: 1000, packaging: 1800, transportation: 2400, loading: 300, unloading: 200, marketCharges: 300, other: 0 }, reportAgeDays: 2 },
  { id: 'delhi', name: 'Delhi', district: 'Azadpur', state: 'Delhi', pricePerKg: 65, expenses: { sorting: 1200, packaging: 2000, transportation: 3800, loading: 400, unloading: 300, marketCharges: 300, other: 0 }, reportAgeDays: 2 },
];

import pomegranateImage from '../assets/pomegranate.svg';
import tomatoImage from '../assets/tomato.svg';
import onionImage from '../assets/onion.svg';
import wheatImage from '../assets/wheat.svg';

export const cropOptions = [
  { name: 'Pomegranate', marathi: 'डाळिंब', image: pomegranateImage },
  { name: 'Tomato', marathi: 'टोमॅटो', image: tomatoImage },
  { name: 'Onion', marathi: 'कांदा', image: onionImage },
  { name: 'Wheat', marathi: 'गहू', image: wheatImage },
];

export const stateOptions = ['Maharashtra', 'Karnataka', 'Gujarat', 'Madhya Pradesh', 'Rajasthan', 'Delhi', 'Uttar Pradesh'];
export const districtsByState = {
  Maharashtra: ['Pune', 'Kolhapur', 'Nagpur', 'Nashik', 'Ahilyanagar', 'Sangli'],
  Karnataka: ['Bengaluru Urban', 'Belagavi', 'Dharwad'],
  Gujarat: ['Ahmedabad', 'Rajkot', 'Surat'],
  'Madhya Pradesh': ['Indore', 'Bhopal', 'Ujjain'],
  Rajasthan: ['Jaipur', 'Kota', 'Jodhpur'],
  Delhi: ['New Delhi', 'Azadpur'],
  'Uttar Pradesh': ['Agra', 'Lucknow', 'Kanpur'],
};
