declare const process: { env: { EXPO_PUBLIC_API_BASE_URL?: string } };

import * as SecureStore from 'expo-secure-store';

export const API_BASE = (process.env.EXPO_PUBLIC_API_BASE_URL || 'http://localhost:4000/api/v1').replace(/\/$/,'');
const TOKEN_KEY = 'greenleaf.access-token';
export async function readToken(){ return SecureStore.getItemAsync(TOKEN_KEY); }
export async function saveToken(token:string){ return SecureStore.setItemAsync(TOKEN_KEY,token); }
export async function clearToken(){ return SecureStore.deleteItemAsync(TOKEN_KEY); }

export async function api<T>(path:string, options:RequestInit={}) : Promise<T> {
  const token=await readToken();
  let response:Response;
  try{
    response=await fetch(`${API_BASE}${path}`,{
      ...options,
      headers:{'Content-Type':'application/json',...(token?{Authorization:`Bearer ${token}`} : {}),...options.headers},
    });
  }catch{
    throw new Error('Cannot reach the school server. Check your internet connection and try again.');
  }
  const payload=await response.json().catch(()=>({}));
  if(!response.ok){
    if(response.status===401) await clearToken();
    throw new Error(payload.error||'Something went wrong. Please try again.');
  }
  return payload as T;
}

export type TeacherClass={id:string;name:string;stream?:string;level:string;level_code:string;is_class_teacher:boolean;student_count:number};
export type Student={id:string;admission_number:string;first_name:string;middle_name?:string;last_name:string;roll_number?:string};
export type Subject={id:string;code:string;name:string};
