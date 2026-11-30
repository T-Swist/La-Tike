import { createSlice, type PayloadAction } from '@reduxjs/toolkit';
import type { AuthUser } from '@latike/types';

export interface AuthState {
  user: AuthUser | null;
  isAuthenticated: boolean;
  /** True once the app has asked the server who is signed in. Guards wait for it before redirecting. */
  isHydrated: boolean;
}

const initialState: AuthState = { user: null, isAuthenticated: false, isHydrated: false };

export const authSlice = createSlice({
  name: 'auth',
  initialState,
  reducers: {
    setCredentials: (state, action: PayloadAction<AuthUser>) => {
      state.user = action.payload;
      state.isAuthenticated = true;
      state.isHydrated = true;
    },
    signedOut: (state) => {
      state.user = null;
      state.isAuthenticated = false;
      // Stays hydrated so guards redirect instead of waiting.
      state.isHydrated = true;
    },
  },
});

export const { setCredentials, signedOut } = authSlice.actions;
export const authReducer = authSlice.reducer;
