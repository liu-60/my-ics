import { createApp } from 'vue';
import ElementPlus from 'element-plus';
import VCalendar from 'v-calendar';
import 'element-plus/dist/index.css';
import 'v-calendar/style.css';
import App from './App.vue';
import './styles.css';

createApp(App).use(ElementPlus).use(VCalendar, {}).mount('#app');
