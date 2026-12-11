import { Router } from 'express';
import { Role } from '@prisma/client';
import prisma from '../prisma';
import { authenticate, authorize } from '../middleware/auth';
import { AuthRequest } from '../types';

const router = Router();
const activePrepaid = {
  billing_mode: 'PREPAID' as const,
  is_active: true,
  is_saas_active: true,
  OR: [{parent_business_id:null}, {parent_business:{is_active:true, is_saas_active:true}}],
};

router.get('/link', authenticate, authorize([Role.ADMIN, Role.KITCHEN_STAFF]), async (req: AuthRequest, res, next) => {
  try {
    const branch = await prisma.business.findFirst({
      where: {id:req.user!.businessId, ...activePrepaid}, select: {unified_qr_token:true},
    });
    res.json({success:true, data:{path: branch ? '/pickup/' + branch.unified_qr_token : null}});
  } catch (err) { next(err); }
});

router.get('/board/:token', async (req, res, next) => {
  try {
    const token = req.params.token;
    const branch = /^m_[A-Za-z0-9_-]{16}$/.test(token) && await prisma.business.findFirst({
      where: {unified_qr_token:token, ...activePrepaid},
      select: {orders:{
        where: {billing_mode:'PREPAID', payment_status:'PAID', token_number:{not:null}, order_status:{in:['PREPARING','READY']}},
        orderBy: [{updated_at:'asc'}, {id:'asc'}],
        select: {token_number:true, order_status:true},
      }},
    });
    if (!branch) {
      res.status(404).json({success:false, message:'Pickup display unavailable.'});
      return;
    }
    const preparing: string[] = [], ready: string[] = [];
    for (const order of branch.orders) {
      if (order.token_number) (order.order_status === 'READY' ? ready : preparing).push(order.token_number);
    }
    res.json({success:true, data:{preparing, ready}});
  } catch (err) { next(err); }
});

export default router;
