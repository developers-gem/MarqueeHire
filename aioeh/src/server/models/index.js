// @ts-check
/**
 * MongoDB models (Mongoose). One file per model; this barrel is the only import path used by the app.
 *
 * Identity & access: User, Role, Permission, RefreshToken, AuditLog
 * Website content:   Page (+ PageRevision), PageSection, Menu, Media (+ MediaUsage), Service, Product, ProductCategory,
 *                    Gallery, Testimonial, BlogPost, FAQ, TeamMember, CaseStudy, Job, Form, Redirect, SEOSettings, WebsiteSettings
 * Operations:        Enquiry, Quote, Customer, Order (+ Basket), Payment, Counter, Outbox
 */
export { newId } from './_base.js';
export { User } from './User.js';
export { Role } from './Role.js';
export { Permission } from './Permission.js';
export { RefreshToken } from './RefreshToken.js';
export { AuditLog } from './AuditLog.js';
export { Media, MediaUsage } from './Media.js';
export { Page, PageRevision } from './Page.js';
export { PageSection } from './PageSection.js';
export { Menu } from './Menu.js';
export { Service } from './Service.js';
export { Product } from './Product.js';
export { ProductCategory } from './ProductCategory.js';
export { Gallery } from './Gallery.js';
export { Testimonial } from './Testimonial.js';
export { BlogPost } from './BlogPost.js';
export { FAQ } from './FAQ.js';
export { TeamMember } from './TeamMember.js';
export { CaseStudy } from './CaseStudy.js';
export { Job } from './Job.js';
export { Form } from './Form.js';
export { Redirect } from './Redirect.js';
export { NotFoundHit } from './NotFoundHit.js';
export { Customer } from './Customer.js';
export { Enquiry } from './Enquiry.js';
export { Quote } from './Quote.js';
export { Order, Basket, ORDER_STATUSES, ORDER_PAYMENT_STATUSES } from './Order.js';
export { Payment, PAYMENT_STATUSES, PAYMENT_PURPOSES } from './Payment.js';
export { PaymentRequest } from './PaymentRequest.js';
export { WebhookEvent } from './WebhookEvent.js';
export { SandboxSession } from './SandboxSession.js';
export { SEOSettings } from './SEOSettings.js';
export { WebsiteSettings, SETTINGS_GROUPS } from './WebsiteSettings.js';
export { Counter, Outbox, nextNumber } from './System.js';

import { Service } from './Service.js';
import { Product } from './Product.js';
import { ProductCategory } from './ProductCategory.js';
import { BlogPost } from './BlogPost.js';
import { Gallery } from './Gallery.js';
import { Testimonial } from './Testimonial.js';
import { FAQ } from './FAQ.js';
import { TeamMember } from './TeamMember.js';
import { CaseStudy } from './CaseStudy.js';
import { Job } from './Job.js';
import { Redirect } from './Redirect.js';
/** Content collections served by the generic CRUD controller (keys match @aioeh/shared/cms collectionSchemas). */
export const COLLECTION_MODELS = { services: Service, products: Product, categories: ProductCategory, posts: BlogPost, galleries: Gallery, testimonials: Testimonial, faqs: FAQ, team: TeamMember, caseStudies: CaseStudy, jobs: Job, redirects: Redirect };
