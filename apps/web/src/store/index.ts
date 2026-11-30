import { configureStore } from '@reduxjs/toolkit';
import { authReducer } from '@latike/utils/client';
import { baseApi } from './baseApi';

/** A new store per browser session (created once in Providers), as Next's App Router expects. */
export function makeStore() {
  return configureStore({
    reducer: { [baseApi.reducerPath]: baseApi.reducer, auth: authReducer },
    middleware: (getDefault) => getDefault().concat(baseApi.middleware),
  });
}

export type AppStore = ReturnType<typeof makeStore>;
export type RootState = ReturnType<AppStore['getState']>;
export type AppDispatch = AppStore['dispatch'];
